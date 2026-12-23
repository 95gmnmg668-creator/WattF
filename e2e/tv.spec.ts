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
import { startTelevision } from '../tests/television.ts';

test.use({ deviceScaleFactor: 2 });

/** WattF as it runs at home, with an imitated meter and two imitated televisions. */
async function atHome() {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), one = await startTelevision(), two = await startTelevision(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  const tokens = fileTokens(join(dir, 'tokens.json')), host = (home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host;
  for (const name of ['127.0.0.1', 'localhost']) tokens.set(`webos:${name}`, { access: 'sleutel', refresh: '', expires: 0 });
  const running = await startMeter(host, { dir, tvs: [{ ...one.address, name: 'Tv woonkamer', control: true }, { ...two.address, host: 'localhost', name: 'Tv slaapkamer', control: true }] });
  const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { one, two, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, async close() { server.closeAllConnections(); server.close(); await running.stop(); one.close(); two.close(); await home.close(); } };
}

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`switches off one of two televisions with a tap on a ${name}`, async ({ page }) => {
    const { one, two, url, close } = await atHome();
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tv-${name}-${what}.png` }); };
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click();
      const row = page.getByRole('button', { name: /^Tv slaapkamer/ });
      await expect(row).toContainText('Aan', { timeout: 15_000 });
      await row.click();
      const off = page.getByRole('button', { name: 'Zet uit' });
      await off.scrollIntoViewIfNeeded();
      await shot('aan');
      two.onOff = 'error';
      await off.click();
      await expect(page.getByRole('alert')).toContainText('Niet gelukt. De tv weigert');
      await shot('mislukt');
      two.onOff = 'standby';
      two.slow = 1000;
      await off.click();
      const going = page.getByRole('button', { name: 'Gaat uit' });
      await expect(going).toHaveAttribute('aria-busy', 'true');
      await shot('wacht');
      await going.click({ force: true });
      await expect(row).toContainText('Stand-by', { timeout: 10_000 });
      await expect(off).toHaveCount(0);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await shot('uit');
      expect([one.offs, two.offs]).toEqual([0, 2]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally { await close(); }
  });
}

test('works in the example home', async ({ page, request }) => {
  await request.put('/api/demo', { data: { day: 'gewoon', hour: 21 } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click();
  const row = page.getByRole('button', { name: /^Tv 1/ });
  await expect(row).toContainText('Aan');
  await row.click();
  await page.getByRole('button', { name: 'Zet uit' }).click();
  await expect(row).toContainText('Uit');
  await expect(page.getByRole('button', { name: 'Zet uit' })).toHaveCount(0);
});
