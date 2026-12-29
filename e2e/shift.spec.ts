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
import { HOUR, startOfDay } from '../shared/time.ts';
import { daikinToken, startDaikin } from '../tests/daikin.ts';
import { market, weather } from '../tests/helpers.ts';

test.use({ deviceScaleFactor: 2 });

const DAY = [8, 7, 6, 6, 7, 9, 14, 22, 26, 24, 20, 17, 15, 15, 17, 21, 27, 34, 32, 26, 20, 15, 12, 10], DEAR = [7, 6, 5, 5, 6, 8, 11, 14, 15, 14, 13, 13, 14, 16, 26, 44, 56, 62, 58, 46, 30, 22, 18, 14];

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`shifts the heating after one tap, on a ${name}`, async ({ page }) => {
    test.setTimeout(120_000);
    const home = await startFakeHome(() => houseAt(20, { temperature: 4, sun: 0 })), daikin = await startDaikin(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
    const midnight = startOfDay(Date.now()), morrow = startOfDay(midnight, 1);
    let clock = midnight + 20.5 * HOUR;
    fileTokens(join(dir, 'tokens.json')).set('onecta', daikinToken());
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, (i) => { const at = from + i * HOUR; return (at >= morrow ? DEAR : DAY)[Math.round((at - startOfDay(at)) / HOUR) % 24]! / 100; }), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 96, (i) => ({ temperature: 4, wind: 15, cover: 1, isDay: i % 24 > 8 && i % 24 < 17 }))
    };
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources, clock: () => clock, boiler: { ...daikin.options, litres: 300 } }), { engine } = running;
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/verwarming-${name}-${what}.png` }); };
    const heading = page.locator('.advice').getByRole('heading', { level: 1 }), next = page.getByRole('button', { name: 'Volgende tip' });
    const find = async (text: RegExp) => { await expect(async () => { if (!text.test(await heading.innerText())) await next.click(); expect(await heading.innerText()).toMatch(text); }).toPass({ timeout: 15_000 }); };
    try {
      await engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      // operating is off, so there is only advice, and where to change that
      await find(/^Zet de verwarming .* een halve graad/);
      await expect(page.getByText('zet dan bij Instellingen Daikin bedienen aan')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Ja, doe maar' })).toHaveCount(0);
      await shot('uit');
      engine.settings.update({ operateDaikin: true });
      await expect(page.getByText('zet dan bij Instellingen')).toHaveCount(0, { timeout: 10_000 });
      await find(/^Mag het .* een halve graad/);
      await shot('vraag');
      await page.getByRole('button', { name: 'Ja, doe maar' }).click();
      const line = page.getByRole('list', { name: 'Gepland' }).getByRole('button', { name: /^Verwarming/ });
      await expect(line).toHaveText(/^Verwarming .*\d\d:00\stot\s\d\d:00\s[+−]0,5\s°C$/);
      await expect(heading).not.toContainText('halve graad');
      expect((await page.locator('.advice').boundingBox())!.y).toBeGreaterThanOrEqual(0);
      await shot('gepland');
      expect(daikin.writes).toEqual([]);

      const { warm } = engine.state().heating!;
      clock = warm!.start + 60_000;
      await engine.heater!.tick();
      expect(daikin.home).toBe(20.5);
      await engine.hub.poll(true);
      await expect(line).toHaveText(/^Verwarming nu \+0,5 °C tot \d\d:00$/, { timeout: 10_000 });
      await shot('bezig');
      await line.click();
      await expect(page.getByText('Daarna gaat de thermostaat terug naar 20 °C.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Zeg af' })).toBeVisible();
      await shot('apparaat');
      await page.getByRole('navigation').getByRole('button', { name: 'Nu' }).click();
      // turned off right then: nothing is sent, and the screen says what is left to do
      engine.settings.update({ operateDaikin: false });
      await expect(heading).toHaveText('De verwarming kan nog op 20,5 °C staan.', { timeout: 10_000 });
      await shot('bedienen-uit');
      engine.settings.update({ operateDaikin: true });
      await expect(line).toContainText('nu +0,5 °C', { timeout: 10_000 });
      // someone turns the thermostat: that stays
      daikin.home = 21.5;
      await engine.hub.poll(true);
      clock += 16 * 60_000;
      engine.heater!.seen(21.5);
      await engine.heater!.tick();
      await expect(heading).toHaveText('De verwarming schuift niet verder.', { timeout: 10_000 });
      await expect(page.getByText('Dat blijft zo.')).toBeVisible();
      await shot('zelf-gedraaid');
      await page.getByRole('button', { name: 'Oké' }).click();
      await expect(page.getByText('Dat blijft zo.')).toHaveCount(0);
      expect([daikin.home, daikin.writes.length]).toEqual([21.5, 1]);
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
