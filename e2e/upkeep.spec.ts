import { mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { Updater } from '../server/update.ts';
import { VersionWatch } from '../server/version.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';
import { group } from './group.ts';

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`updates after a tap, gives a copy and lets another device in, on a ${name}`, async ({ page }) => {
    const home = await startFakeHome(() => houseAt(13, { temperature: 7, sun: 0 })), dir = mkdtempSync(join(tmpdir(), 'wattf-')), at = Date.parse('2026-12-24T09:00:00Z');
    const sources = {
      market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
      weather: async () => weather(startOfDay(Date.now(), -1), 240, () => ({ temperature: 7 }))
    };
    const answer = join(dir, 'status.json'), version = new VersionWatch({ sha: 'a'.repeat(40), at }, async () => ({ sha: 'b'.repeat(40), at: at + HOUR }), new Updater(join(dir, 'update-request'), answer));
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources, version });
    const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const row = (what: string) => page.locator('.row').filter({ has: page.getByText(what, { exact: true }) });
    const shot = async (what: string) => { if (!process.env.SHOTS) return; await row('Reservekopie').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/bijwerken-${name}-${what}.png` }); };
    try {
      await running.engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      const looks = page.waitForRequest((r) => r.url().endsWith('/api/update') && r.method() === 'POST');
      await page.getByRole('navigation').getByRole('button', { name: 'Instellingen' }).click();
      expect((await (await looks).response())!.status()).toBe(200);
      await group(page, 'WattF zelf');
      await expect(row('Versie')).toContainText('24 dec 10:00. Er is een nieuwere, van 24 dec 11:00.');
      await shot('nieuwere');
      await row('Versie').getByRole('button', { name: 'Werk bij' }).click();
      await expect(row('Versie')).toContainText('Bijwerken is bezig');
      await expect(row('Versie').getByRole('button')).toBeDisabled();
      await shot('bezig');
      writeFileSync(answer, JSON.stringify({ phase: 'failed', sha: 'b'.repeat(40), at: Date.now() + 1000, problem: 'De nieuwe versie startte niet. De vorige staat er weer op.' }));
      await expect(row('Versie')).toContainText('De vorige staat er weer op.', { timeout: 8000 });
      await expect(row('Versie').getByRole('button', { name: 'Probeer opnieuw' })).toBeEnabled();

      const download = page.waitForEvent('download');
      await row('Reservekopie').getByText('Bewaar').click();
      expect((await download).suggestedFilename()).toMatch(/^wattf-reservekopie-.*\.tar\.gz$/);
      await expect(row('Reservekopie')).toContainText('Laatste: net.', { timeout: 8000 });

      await row('Nieuw toestel').getByRole('button', { name: 'Toon code' }).click();
      await expect(row('Nieuw toestel')).toContainText(running.access!.code);
      await shot('mislukt');

      // a device that is lost
      const old = running.access!.code;
      running.access!.enter(old, undefined, 'iPhone');
      await row('Toegelaten toestellen').getByRole('button', { name: 'Bekijk' }).click();
      await expect(row('iPhone')).toContainText('Net nog gebruikt.');
      await row('iPhone').getByRole('button').click();
      await row('iPhone').scrollIntoViewIfNeeded();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/toestellen-${name}.png` });
      await expect(row('iPhone')).toContainText('Zeker weten?');
      await row('iPhone').getByRole('button').click();
      await expect(row('iPhone')).toHaveCount(0);
      await expect(row('Toegelaten toestellen')).toContainText('Er is nog geen ander toestel toegelaten.');
      expect(running.access!.list()).toEqual([]);
      expect(running.access!.code).not.toBe(old);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally {
      await page.close();
      server.closeAllConnections();
      server.close();
      await running.stop();
      await home.close();
    }
  });
}
