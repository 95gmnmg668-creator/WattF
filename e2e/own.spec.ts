import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';

for (const [name, width, height] of [['wall', 1005, 600], ['phone', 390, 844]] as const) {
  test(`adds, measures, renames and takes away an appliance on a ${name}`, async ({ page }) => {
    // it waits several times for the screen to ask for news, and that alone can take most of the usual 30 seconds
    test.setTimeout(120_000);
    const meter = createServer((req, res) => { res.end(JSON.stringify(req.url === '/api' ? { product_type: 'HWE-P1' } : { active_power_w: 640, active_power_l1_w: 210, active_power_l2_w: 310, active_power_l3_w: 120, total_power_import_kwh: 1000, total_power_export_kwh: 0 })); });
    await new Promise<void>((r) => meter.listen(0, '127.0.0.1', r));
    let at = Date.now(), n = 0;
    const running = await startMeter(`127.0.0.1:${(meter.address() as AddressInfo).port}`, { clock: () => at, dir: mkdtempSync(join(tmpdir(), 'wattf-')) });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    // for whoever wants to look at the screens
    const shots = process.env.SHOTS, shot = async (k: string) => { if (shots) await page.screenshot({ path: join(shots, `${name}-${k}.png`) }); };
    try {
      // invented readings instead of waiting for the meter
      running.engine.hub.stop();
      await running.engine.hub.poll(true);
      const r = running.engine.recogniser!, soon = { timeout: 20_000 };
      at = Date.now();
      const feed = (seconds: number, watts: number) => { for (let s = 0; s < seconds; s += 5) r.add(at += 5000, [210 + (n++ % 3) + watts, 310 + (n % 4), 120]); };
      feed(60, 0);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      const nav = page.getByRole('navigation'), title = page.locator('.learning h2'), row = (text: string | RegExp) => page.locator('.list').getByRole('button', { name: text });
      await nav.getByRole('button', { name: 'Apparaten' }).click();
      await row('Voeg een apparaat toe').click();
      const field = page.getByLabel('Hoe heet het?'), add = page.getByRole('button', { name: 'Voeg toe en meet' });
      await field.fill('droger');
      await expect(page.getByText('Die naam staat er al bij.')).toBeVisible();
      await expect(add).toBeDisabled();
      await field.fill('Aquarium');
      await shot('1');
      await add.click();
      await expect(title).toHaveText('Zet hem nu aan');
      await expect(nav.getByRole('button', { name: 'WattF meet: Aquarium' })).toBeVisible();
      feed(40, 0);
      await expect(page.locator('.meter')).toBeVisible(soon);
      await shot('2');
      feed(30, 90);
      await expect(title).toHaveText('Zet hem nu weer uit', soon);
      await expect(page.getByText('± 90 W')).toBeVisible();
      await shot('3');
      feed(40, 0);
      await expect(title).toHaveText('Gemeten', soon);
      await expect(page.getByText('Te klein om later op de meter te herkennen.')).toBeVisible();
      await expect(row(/^Aquarium.*Gemeten.*± 90 W/)).toBeVisible();
      await shot('4');
      await page.getByRole('button', { name: 'Klaar' }).click();
      await expect(title).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Meet opnieuw' })).toBeVisible();

      await row('Voeg een apparaat toe').click();
      await field.fill('Frituurpan');
      await field.press('Enter');
      await expect(title).toHaveText('Zet hem nu aan');
      feed(60, 0);
      feed(120, 1850);
      await expect(title).toHaveText('Gemeten', soon);
      await expect(page.getByText(/Alles mag weer aan na [56] minuten/)).toBeVisible();
      await expect(page.getByText('± 1.850 W')).toBeVisible();
      await shot('5');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      feed(20 * 60, 1850);
      await expect(title).toHaveText('Genoeg gezien', soon);
      await page.getByRole('button', { name: 'Stop, dit is genoeg' }).click();
      await page.getByRole('button', { name: 'Klaar' }).click();
      await expect(page.getByText('WattF herkent hem aan één opname.')).toBeVisible();
      const label = page.getByLabel('Naam', { exact: true });
      await label.fill('Airfryer');
      await label.press('Enter');
      await expect(row(/^Airfryer/)).toBeVisible();
      // the same one stays open
      await expect(label).toHaveValue('Airfryer');
      await shot('6');
      await page.getByRole('button', { name: 'Haal weg' }).click();
      await page.getByRole('button', { name: 'Toch niet' }).click();
      await page.getByRole('button', { name: 'Haal weg' }).click();
      await page.getByRole('button', { name: 'Haal weg' }).click();
      await expect(row(/^Airfryer/)).toHaveCount(0);
      await expect(row(/^Aquarium/)).toBeVisible();
    } finally { server.closeAllConnections(); server.close(); await running.stop(); meter.closeAllConnections(); meter.close(); }
  });
}
