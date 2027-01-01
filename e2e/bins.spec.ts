import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';
import { group } from './group.ts';

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`says the evening before which bin goes out, on a ${name}`, async ({ page }) => {
    const home = await startFakeHome(() => houseAt(19, { temperature: 7, sun: 0 })), midnight = startOfDay(Date.now());
    let clock = midnight + 16 * HOUR;
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 240, (i) => ({ temperature: 7, isDay: i % 24 > 8 && i % 24 < 17 }))
    };
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir: mkdtempSync(join(tmpdir(), 'wattf-')), sources, clock: () => clock });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/kliko-${name}-${what}.png` }); };
    const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to }).click(), row = page.locator('.row', { hasText: 'Kliko-dagen' });
    const claim = async () => { await page.getByRole('button', { name: 'Ik wil de credits' }).click(); await page.locator('.credits').getByRole('button', { name: 'Robin' }).click(); };
    // relative to today, so these days follow no real schedule
    const day = (n: number) => localDate(startOfDay(midnight, n) + HOUR);
    try {
      await running.engine.hub.poll(true);
      running.engine.settings.update({ wearers: [{ name: 'Robin', shift: 0, settled: 0, told: null }] });
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      await go('Instellingen');
      await group(page, 'Gezin');
      await row.getByRole('button', { name: 'Plak lijst' }).click();
      await row.getByLabel('Lijst met kliko-dagen').fill('morgen GFT');
      await row.getByRole('button', { name: 'Bewaar' }).click();
      await expect(row).toContainText('Regel 1 begint niet met een datum');
      await row.getByLabel('Lijst met kliko-dagen').fill(`${day(1)} GFT\n${day(3)} restafval`);
      await row.scrollIntoViewIfNeeded();
      await shot('plakken');
      await row.getByRole('button', { name: 'Bewaar' }).click();
      await expect(row).toContainText('Nog 2 dagen');
      await row.scrollIntoViewIfNeeded();
      await shot('bewaard');

      await go('Nu');
      await expect(page.locator('.dial')).toBeVisible();
      await expect(page.locator('.bin')).toHaveCount(0);
      clock = midnight + 19 * HOUR;
      await page.reload();
      await expect(page.locator('.bin')).toContainText('Zet de kliko met GFT buiten.Morgen geleegd');
      await shot('avond');
      await expect(page.locator('.bin.last')).toHaveCount(0);

      // still not outside in the morning: now it stands out
      clock = startOfDay(midnight, 1) + 7.5 * HOUR;
      await page.reload();
      await expect(page.locator('.bin.last')).toContainText('Vandaag wordt hij geleegd');
      await shot('ochtend');
      await page.getByRole('button', { name: 'Staat buiten' }).click();
      await expect(page.locator('.bin')).toHaveCount(0);
      await claim();

      // the next day, once it has been emptied
      clock = startOfDay(midnight, 1) + 16 * HOUR;
      await page.reload();
      await expect(page.locator('.bin')).toContainText('Haal de kliko met GFT weer binnen.Vandaag geleegd');
      await shot('binnen');
      await page.getByRole('button', { name: 'Staat binnen' }).click();
      await expect(page.locator('.bin')).toHaveCount(0);
      await claim();
      await expect(page.locator('.credits')).toContainText('Robin krijgt een bonuspunt.');
      await shot('bonus');

      clock = startOfDay(midnight, 5) + 12 * HOUR;
      await page.reload();
      await expect(page.locator('.bin')).toContainText('Haal de kliko met restafval weer binnen.');
      await page.getByRole('button', { name: 'Staat binnen' }).click();
      await expect(page.locator('.agenda')).toContainText('De kliko-dagen zijn op. Plak een nieuwe lijst bij Instellingen.');
      await go('Instellingen');
      await group(page, 'Gezin');
      await row.getByRole('button', { name: 'Wis' }).click();
      await row.getByRole('button', { name: 'Zeker weten?' }).click();
      await expect(row.getByRole('button', { name: 'Plak lijst' })).toBeVisible();
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      await home.close();
    }
  });
}
