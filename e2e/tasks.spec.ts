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

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`remembers what the family must not forget, on a ${name}`, async ({ page }) => {
    const home = await startFakeHome(() => houseAt(19, { temperature: 7, sun: 0 })), midnight = startOfDay(Date.now());
    let clock = midnight + 16 * HOUR;
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 240, (i) => ({ temperature: 7, isDay: i % 24 > 8 && i % 24 < 17 }))
    };
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir: mkdtempSync(join(tmpdir(), 'wattf-')), sources, clock: () => clock });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/taken-${name}-${what}.png` }); };
    const row = page.getByRole('group', { name: 'Niet vergeten' }), say = async (text: string) => {
      await page.getByRole('textbox', { name: 'Je vraag' }).fill(text);
      await page.getByRole('button', { name: 'Vraag', exact: true }).click();
      await expect(page.locator('.said')).toHaveText(text);
    };
    try {
      await running.engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      await expect(page.locator('.dial')).toBeVisible();
      await expect(row).toHaveCount(0);
      await page.getByRole('button', { name: 'Vraag iets' }).click();
      await say('glansspoelmiddel niet vergeten');
      await say('stofzuigen niet vergeten');
      await say('melk niet vergeten');
      await expect(page.locator('.ask h1')).toHaveText('Staat erbij.');
      await expect(row.getByRole('button')).toHaveText(['Melk', 'Stofzuigen', '+1']);
      await shot('toevoegen');
      await say('morgen planten water geven');
      await expect(page.locator('.ask h1')).toContainText('Staat erbij voor');
      await page.getByRole('button', { name: 'Sluiten' }).click();
      await expect(row.getByRole('button')).toHaveText(['Melk', 'Stofzuigen', '+1']);
      await shot('nu');
      // one row on the wall, that leaves the clock alone
      const bar = (await page.locator('.agenda').boundingBox())!;
      expect(bar.x).toBeGreaterThanOrEqual(0);
      expect(bar.x + bar.width).toBeLessThanOrEqual(width);
      if (name === 'wall') expect(bar.height).toBeLessThan(100);

      await row.getByRole('button', { name: 'Nog 1' }).click();
      const panel = page.getByRole('region', { name: 'Taken' });
      await expect(panel.getByRole('button', { name: /Melk|Stofzuigen|Glansspoelmiddel|Planten water geven/ })).toHaveCount(4);
      await expect(row).toHaveCount(0);
      await shot('alles');
      await panel.getByRole('button', { name: 'Sluiten' }).click();

      const milk = row.getByRole('button', { name: 'Melk' });
      await milk.click();
      await expect(milk).toHaveAttribute('aria-pressed', 'true');
      await shot('gedaan');
      await milk.click();
      await expect(milk).toHaveAttribute('aria-pressed', 'false');
      await milk.click();
      await expect(milk).toHaveAttribute('aria-pressed', 'true');
      clock += 10_000;
      await page.reload();
      await expect(row.getByRole('button')).toHaveText(['Stofzuigen', 'Glansspoelmiddel']);

      clock = startOfDay(midnight, 1) + 8 * HOUR;
      await page.reload();
      await expect(row.getByRole('button').first()).toHaveText('Planten water geven');
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      await home.close();
    }
  });
}
