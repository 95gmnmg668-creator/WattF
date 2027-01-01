import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { VersionWatch } from '../server/version.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { startBridge } from '../tests/bridge.ts';
import { market, weather } from '../tests/helpers.ts';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

test('shows how full the tablet is, and whether it is charging', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const own = window as unknown as { level: number; plugged: boolean; fully: object };
    own.level = 76; own.plugged = false;
    own.fully = { getBatteryLevel: () => own.level, isPlugged: () => own.plugged };
  });
  const set = (level: number, plugged: boolean) => page.evaluate(([l, p]) => { Object.assign(window, { level: l, plugged: p }); }, [level, plugged] as const);
  const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/batterij-${what}.png` }); };
  const battery = page.getByRole('img', { name: /Batterij van de tablet/ });
  await page.request.put('/api/demo', { data: { day: 'gewoon', hour: 20 } });
  await page.goto('/');
  await expect(battery).toHaveText('76%');
  await expect(battery).toHaveAccessibleName('Batterij van de tablet 76%');
  await shot('los');
  await set(77, true);
  await page.clock.runFor(10_000);
  await expect(battery).toHaveAccessibleName('Batterij van de tablet 77%, aan de lader');
  await shot('lader');
  await set(14, false);
  await page.clock.runFor(10_000);
  await expect(battery).toHaveClass(/low/);
  await shot('laag');
  // an answer that makes no sense is not shown
  await set(-1, false);
  await page.clock.runFor(10_000);
  await expect(battery).toHaveCount(0);
});

test('shows no battery in a browser that cannot tell', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.source')).toBeAttached();
  await expect(page.locator('.battery')).toHaveCount(0);
});

// a home with round buttons, and in the evening a message about the bin
for (const hour of [13, 22]) {
  test(`stands on one line in the corner, clear of the rest, at ${hour}:00`, async ({ page }) => {
    const now = startOfDay(Date.parse('2026-12-24T09:00:00Z')) + hour * HOUR, home = await startFakeHome(() => houseAt(hour, { temperature: 7, sun: 0 })), bridge = await startBridge();
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(now, -1), 240, () => ({ temperature: 7, code: 0 }))
    };
    const version = new VersionWatch({ sha: 'a'.repeat(40), at: now - 20 * HOUR }, async () => ({ sha: 'b'.repeat(40), at: now - HOUR }));
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir: mkdtempSync(join(tmpdir(), 'wattf-')), sources, clock: () => now, version, bridge: { host: bridge.host, key: 'sleutel' } });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      running.engine.bins.replace('2026-12-25 restafval', now);
      await page.addInitScript(() => { Object.assign(window, { fully: { getBatteryLevel: () => 76, isPlugged: () => false } }); });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      await expect(page.locator('.now .shortcuts')).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('.source')).toContainText('er is een nieuwere');
      const told = hour === 22;
      await expect(page.locator('.agenda')).toHaveCount(told ? 1 : 0);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/batterij-thuis-${hour}.png` });
      await page.evaluate(() => { Object.assign(window, { fully: { getBatteryLevel: () => 9, isPlugged: () => false } }); document.dispatchEvent(new Event('visibilitychange')); });
      await expect(page.locator('.battery')).toHaveClass(/low/);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/batterij-thuis-laag-${hour}.png` });
      const box = async (what: string) => (await page.locator(what).boundingBox())!, line = await box('.source'), messages = told ? await box('.agenda') : null, buttons = await box('.shortcuts'), advice = await box('.advice');
      expect(line.height).toBeLessThan(24);
      expect(line.x + line.width).toBeLessThanOrEqual(1280);
      expect(line.y + line.height).toBeLessThanOrEqual(800);
      expect(line.x).toBeGreaterThan(buttons.x + buttons.width);
      if (messages) expect(messages.y + messages.height).toBeLessThanOrEqual(line.y);
      expect(advice.y + advice.height).toBeLessThanOrEqual((messages ?? line).y + 1);
    } finally {
      server.closeAllConnections();
      server.close();
      await running.stop();
      bridge.close();
      await home.close();
    }
  });
}
