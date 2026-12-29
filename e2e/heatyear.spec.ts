import { mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens } from '../server/tokens.ts';
import { monthAfter } from '../shared/heatyear.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { daikinToken, startDaikin } from '../tests/daikin.ts';
import { market, weather } from '../tests/helpers.ts';

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`tells on a ${name} that the heating used more than a year earlier`, async ({ page }) => {
    const home = await startFakeHome(() => houseAt(14, { temperature: 7, sun: 0 })), daikin = await startDaikin(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
    const midnight = startOfDay(Date.now()), month = monthAfter(localDate(midnight).slice(0, 7), -1), asked: string[] = [];
    fileTokens(join(dir, 'tokens.json')).set('onecta', daikinToken());
    writeFileSync(join(dir, 'months.json'), JSON.stringify({ devices: { heating: { heating: { [monthAfter(month, -12)]: 440, [month]: 590 } } } }));
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.1), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(midnight, -1), 96, () => ({ cover: 1 })),
      month: async (_: unknown, m: string) => { asked.push(m); return Array.from({ length: 30 }, () => (m === month ? 5 : 6)); }
    };
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources, clock: () => midnight + 14 * HOUR, boiler: daikin.options });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/heatyear-${name}-${what}.png` }); };
    try {
      await running.engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      const title = page.getByRole('heading', { name: 'Je verwarming gebruikt meer dan anders.' });
      await expect(title).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(/ 22% meer dan een jaar eerder, ook als ik het weer meereken\. Dat kostte ongeveer €\d+\./)).toBeVisible();
      await shot('nu');
      await page.getByRole('button', { name: 'Bekijk' }).click();
      const year = page.getByRole('region', { name: 'Vergeleken met een jaar eerder' });
      await expect(year).toContainText('590 kWh');
      await expect(year).toContainText('± 484 kWh');
      await shot('apparaat');
      await page.getByRole('navigation').getByRole('button', { name: 'Nu' }).click();
      await page.getByRole('button', { name: 'Oké' }).click();
      await expect(title).toHaveCount(0);
      await page.reload();
      await expect(page.locator('.advice h1')).toBeVisible();
      await expect(title).toHaveCount(0);
      expect(asked.sort()).toEqual([monthAfter(month, -12), month]);
    } finally {
      await new Promise((r) => { server.closeAllConnections(); server.close(r); });
      await running.stop();
      await home.close();
      await daikin.close();
    }
  });
}
