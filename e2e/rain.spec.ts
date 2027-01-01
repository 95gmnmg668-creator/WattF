import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { STEP } from '../shared/rain.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { RainStep } from '../shared/types.ts';
import { market, weather } from '../tests/helpers.ts';

test.use({ deviceScaleFactor: 2 });

// a tablet on the wall, a smaller one, and a phone
for (const [name, width, height] of [['wall', 1280, 800], ['tablet', 960, 600], ['phone', 390, 844]] as const) {
  test(`says when a shower comes and when thunder does, on a ${name}`, async ({ page }) => {
    const home = await startFakeHome(() => houseAt(14, { temperature: 7, sun: 0 })), midnight = startOfDay(Date.now()), now = midnight + 14 * HOUR;
    const shower = [0, 0, 0.4, 1.2, 4, 14, 7, 2, 1, 0.3];
    let rain: RainStep[] = Array.from({ length: 24 }, (_, i) => ({ start: now + i * STEP, mm: shower[i] ?? 0 }));
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 240, (i) => ({ temperature: 7, cover: 0.9, rain: 0, isDay: i % 24 > 8 && i % 24 < 17 })),
      thunder: async () => [midnight + 19 * HOUR], rain: async () => rain
    };
    let clock = now;
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir: mkdtempSync(join(tmpdir(), 'wattf-')), sources, clock: () => clock });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/regen-${name}-${what}.png` }); };
    try {
      await running.engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      const lines = page.getByRole('list', { name: 'Weer' }).getByRole('listitem'), panel = page.getByRole('region', { name: 'Weer' });
      await expect(lines).toHaveText(['Onweer verwacht vanaf 19:00', 'Harde regen over 10 minuten, tot 14:50']);
      await expect(page.locator('.walker')).toHaveCount(1);
      await expect(page.locator('.walker .umbrella')).toHaveCount(1);
      await shot('nu');
      await page.locator('.weather-sign').click();
      await expect(panel).toContainText('Harde regen over 10 minuten, tot 14:50');
      await expect(panel.getByRole('link', { name: 'Bron: Buienradar.nl' })).toHaveAttribute('href', 'https://www.buienradar.nl');
      await expect(panel.locator('.bars i')).toHaveCount(24);
      // everything fits without scrolling
      expect(await panel.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
      await shot('paneel');

      clock = now + STEP;
      rain = rain.map((s) => ({ ...s, start: s.start + STEP, mm: 0 }));
      await running.engine.refresh();
      await page.reload();
      await expect(lines).toHaveText(['Onweer verwacht vanaf 19:00']);
      await expect(page.locator('.walker')).toHaveCount(0);
      await page.locator('.weather-sign').click();
      await expect(panel).toContainText('Droog tot 16:05');
      await expect(panel.locator('.bars')).toHaveCount(0);
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      await home.close();
    }
  });
}
