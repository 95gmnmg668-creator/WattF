import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens } from '../server/tokens.ts';
import { newYear } from '../shared/newyear.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { daikinToken, startDaikin } from '../tests/daikin.ts';
import { market, weather } from '../tests/helpers.ts';

test.use({ deviceScaleFactor: 2 });

/** What power costs without the taxes on a winter day, and a dear morning after it. */
const DAY = [8, 7, 6, 6, 7, 9, 14, 22, 26, 24, 20, 17, 15, 15, 17, 21, 27, 34, 32, 26, 20, 15, 12, 10], DEAR = [7, 6, 5, 5, 6, 12, 38, 58, 62, 52, 44, 38, 34, 34, 36, 42, 50, 56, 52, 40, 30, 22, 18, 14];

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`heats the water once more at a moment that someone agreed to, on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), daikin = await startDaikin(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
    // the clock runs past midnight, and the screen for the new year would cover everything
    const today = startOfDay(Date.now()), midnight = newYear(startOfDay(today, 1)) ? startOfDay(today, -1) : today, morrow = startOfDay(midnight, 1);
    let clock = midnight + 20.5 * HOUR;
    daikin.water = { target: 50, now: 46, settable: true };
    fileTokens(join(dir, 'tokens.json')).set('onecta', daikinToken());
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, (i) => { const at = from + i * HOUR; return (at >= morrow ? DEAR : DAY)[Math.round((at - startOfDay(at)) / HOUR) % 24]! / 100; }), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 96, (i) => ({ temperature: 2, wind: 5, cover: 1, isDay: i % 24 > 8 && i % 24 < 17 }))
    };
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources, clock: () => clock, boiler: { ...daikin.options, litres: 300 } }), { engine } = running;
    engine.settings.update({ operateDaikin: true });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/boost-${name}-${what}.png` }); };
    const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to }).click(), boiler = () => page.locator('.list').getByRole('button', { name: /^Boiler/ }).click();
    try {
      await engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(/Mag de boiler (morgen|vannacht|vanavond)?.*om \d\d:00 extra verwarmen\?/);
      await expect(page.getByText('Zonder ja gebeurt er niets.')).toBeVisible();
      await shot('vraag');
      await page.getByRole('button', { name: 'Nee', exact: true }).click();
      await expect(page.getByText('Zonder ja gebeurt er niets.')).toHaveCount(0);

      // someone picks an hour after all
      await go('Apparaten');
      await boiler();
      await page.getByRole('button', { name: 'Extra verwarmen' }).click();
      await page.getByRole('button', { name: 'Later', exact: true }).click();
      await expect(page.getByText('naar schatting')).toBeVisible();
      await shot('kiezen');
      // the hour passes while someone looks at it: that never becomes beginning now
      const before = clock;
      clock += 2 * HOUR;
      await expect(page.getByRole('button', { name: 'Extra verwarmen' })).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('button', { name: 'Begin nu' })).toHaveCount(0);
      clock = before;
      await page.getByRole('button', { name: 'Extra verwarmen' }).click();
      await page.getByRole('button', { name: 'Eerder', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Begin nu' })).toBeVisible();
      await page.getByRole('button', { name: 'Later', exact: true }).click();
      await page.getByRole('button', { name: 'Later', exact: true }).click();
      await page.getByRole('button', { name: 'Plan in' }).click();
      const { at } = await expect.poll(() => engine.state().boost?.current).toBeTruthy().then(() => engine.state().boost!.current!);
      await expect(page.getByRole('button', { name: 'Zeg af' })).toBeVisible();
      await shot('gepland');
      expect(daikin.writes).toEqual([]);

      // a minute late, because on the last day of the year midnight itself belongs to the fireworks
      clock = at + 60_000;
      await engine.boost!.tick();
      await expect(page.getByText('Verwarmt extra tot 50 °C')).toBeVisible({ timeout: 10_000 });
      expect(daikin.writes.map((w) => w.body.value)).toEqual([55]);
      await expect(page.getByRole('button', { name: 'Hoger' })).toHaveCount(0);
      await shot('bezig');
      await page.getByRole('button', { name: 'Stop', exact: true }).click();
      await expect(page.getByText('Gaat terug naar 50 °C')).toBeVisible();
      // turned off right then: nothing is sent, and the screen says that the boiler is still warmer
      engine.settings.update({ operateDaikin: false });
      await expect(page.getByRole('alert')).toContainText('55 °C', { timeout: 10_000 });
      // Daikin reports the new temperature only after a while
      await engine.climate.get('boiler')!.settled;
      await expect(page.getByRole('alert')).toContainText('De boiler staat nog op 55 °C.', { timeout: 10_000 });
      await go('Nu');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('De boiler staat nog op 55 °C.');
      await shot('nog-warm');
      engine.settings.update({ operateDaikin: true });
      await go('Apparaten');
      if (name === 'phone') await boiler();
      await engine.climate.get('boiler')!.settled;
      await engine.boost!.tick();
      await expect(page.getByText('Extra verwarmen is gestopt.')).toBeVisible({ timeout: 10_000 });
      expect(daikin.water.target).toBe(50);

      // the computer sleeps through the next one
      engine.boost!.plan({ at: clock + HOUR, aim: 50, gain: 0.2, asked: true });
      clock += 5 * HOUR;
      await engine.boost!.tick();
      await go('Nu');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('De boiler is niet extra verwarmd.', { timeout: 10_000 });
      await expect(page.getByText('je computer sliep')).toBeVisible();
      await shot('gemist');
      await page.getByRole('button', { name: 'Oké' }).click();
      await expect(page.getByText('je computer sliep')).toHaveCount(0);
      expect(daikin.writes.length).toBe(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      await daikin.close();
      await home.close();
    }
  });
}
