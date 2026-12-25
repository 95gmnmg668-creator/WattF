import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';

const MINUTE = 60_000;

for (const [name, width, height] of [['wall', 960, 600], ['phone', 390, 844]] as const) {
  test(`shows live what it sees while it records an appliance on a ${name}`, async ({ page }) => {
    // it waits several times for the screen to ask for news, and that alone can take most of the usual 30 seconds
    test.setTimeout(90_000);
    const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 }));
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir: mkdtempSync(join(tmpdir(), 'wattf-')) });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      // an hour of invented readings instead of waiting for the meter
      running.engine.hub.stop();
      const r = running.engine.recogniser!, begin = Date.now() + MINUTE;
      let minute = 0;
      const until = (end: number) => { for (; minute < end; minute += 1 / 12) r.add(begin + minute * MINUTE, [200, 300, 60 + (minute > 2 ? 2400 : 0)]); };
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      const nav = page.getByRole('navigation'), chip = nav.getByRole('button', { name: 'WattF neemt de droger op' }), title = page.locator('.learning h2');
      await nav.getByRole('button', { name: 'Apparaten' }).click();
      await page.getByRole('button', { name: /^Droger/ }).click();
      await expect(chip).toHaveCount(0);
      await page.getByRole('button', { name: 'Neem een beurt op' }).click();
      await expect(title).toHaveText('Zet de droger nu aan');
      until(5);
      await expect(title).toHaveText('WattF ziet hem', { timeout: 20_000 });
      await expect(page.getByText('2.960 W', { exact: true })).toBeVisible();
      await expect(page.getByText('± 2.400 W')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Stop en bewaar' })).toHaveCount(0);
      until(12);
      await expect(title).toHaveText('Alles mag weer aan', { timeout: 20_000 });
      // also elsewhere it is clear that a recording goes on
      await nav.getByRole('button', { name: 'Prijzen' }).click();
      until(25);
      await chip.click();
      await expect(title).toHaveText('Genoeg gezien', { timeout: 20_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByRole('button', { name: 'Stop en bewaar' }).click();
      await expect(page.getByText('Opgenomen. Vanaf nu probeert WattF hem te herkennen.')).toBeVisible();
      await expect(page.getByRole('figure')).toBeVisible();
      await expect(chip).toHaveCount(0);
    } finally { server.closeAllConnections(); server.close(); await running.stop(); await home.close(); }
  });
}
