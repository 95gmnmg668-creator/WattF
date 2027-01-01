import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';
import { group } from './group.ts';

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['tablet', 960, 600], ['phone', 390, 844]] as const) {
  test(`says in the morning who needs a jacket and learns from a tap, on a ${name}`, async ({ page }) => {
    const home = await startFakeHome(() => houseAt(8, { temperature: 9, sun: 0 })), midnight = startOfDay(Date.now());
    let clock = midnight + 8 * HOUR;
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 240, (i) => ({ temperature: i % 24 >= 12 && i % 24 < 19 ? 17 : 9, wind: 4, cover: 0.3, code: 1, rain: 0, isDay: i % 24 > 7 && i % 24 < 20 }))
    };
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir: mkdtempSync(join(tmpdir(), 'wattf-')), sources, clock: () => clock });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/jas-${name}-${what}.png` }); };
    try {
      await running.engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      const line = page.locator('button.jacket'), panel = page.getByRole('region', { name: 'Jas' });
      await expect(line).toHaveText('Jas aan, van 12:00 tot 19:00 kan hij uit');
      await shot('nu');

      await page.getByRole('button', { name: 'Instellingen' }).click();
      await group(page, 'Gezin');
      for (const [i, who] of ['Robin', 'Sam', 'Kim'].entries()) {
        await page.getByLabel(`Naam ${i + 1} van het huishouden`).fill(who);
        await page.getByLabel(`Naam ${i + 1} van het huishouden`).press('Enter');
        await expect(page.getByLabel(`Naam ${i + 2} van het huishouden`)).toBeVisible();
      }
      await page.getByText('Namen van het huishouden').scrollIntoViewIfNeeded();
      await expect(page.getByLabel('Naam 1 van het huishouden')).toBeInViewport();
      const field = (await page.getByLabel('Naam 2 van het huishouden').boundingBox())!;
      expect(field.width).toBeGreaterThan(100);
      await shot('namen');
      await page.getByRole('button', { name: 'Nu', exact: true }).click();
      await line.click();
      await expect(panel).toContainText('Het voelt als 9° om 08:00 en 17° om 12:00.');
      await panel.getByRole('button', { name: 'Kim: te koud' }).click();
      await expect(panel.getByRole('button', { name: 'Kim: te koud' })).toHaveAttribute('aria-pressed', 'true');
      await expect(panel).toContainText('KimJas aanTe koud');
      await panel.getByRole('button', { name: 'Sam: oké' }).click();
      await expect(panel.getByRole('button', { name: 'Sam: oké' })).toHaveAttribute('aria-pressed', 'true');
      expect(await panel.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
      await shot('paneel');
      await panel.getByRole('button', { name: 'Sluiten' }).click();
      await expect(line).toContainText('Robin en Sam: jas aan, van 12:00 tot 19:00 kan hij uit');
      await expect(line).toContainText('Kim: jas aan');
      await shot('nu-verschil');

      // later on the day it no longer stands there by itself
      clock = midnight + 16 * HOUR;
      await running.engine.refresh();
      await page.reload();
      await expect(page.locator('.weather-sign')).toBeVisible();
      await expect(line).toHaveCount(0);
      await page.locator('.weather-sign').click();
      await page.getByRole('region', { name: 'Weer' }).locator('.to-sky').click();
      await expect(panel).toBeVisible();
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      await home.close();
    }
  });
}
