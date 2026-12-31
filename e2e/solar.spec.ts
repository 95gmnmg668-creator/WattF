import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { sunHeight } from '../server/adapters/solaredge-cloud.ts';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens } from '../server/tokens.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';
import { solarToken, startSolaredge } from '../tests/solaredge.ts';

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`shows what the panels gave on a ${name}`, async ({ page }) => {
    // the last quarter of yesterday only counts five minutes after midnight, so just after midnight the test starts a bit later
    const clock = Date.now, early = clock() - startOfDay(clock()) < 6 * 60_000;
    if (early) Date.now = () => clock() + 6 * 60_000;
    const home = await startFakeHome(() => houseAt(14, { temperature: 7, sun: 0 })), edge = await startSolaredge(), dir = mkdtempSync(join(tmpdir(), 'wattf-')), midnight = startOfDay(Date.now(), -1);
    edge.watts = (at) => (sunHeight(at) > 1 ? Math.round(90 * sunHeight(at)) : null);
    fileTokens(join(dir, 'tokens.json')).set('solaredge', solarToken());
    const quarters = [];
    for (let start = midnight; start < startOfDay(Date.now()); start += HOUR / 4) quarters.push({ start, imported: 0.2, exported: 0, sun: null, gap: false });
    mkdirSync(join(dir, 'history'));
    writeFileSync(join(dir, 'history', `${localDate(midnight)}.json`), JSON.stringify({ quarters }));
    const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24) };
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources, solar: { ...edge.options, site: '123' } }), server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/zon-${name}-${what}.png` }); };
    const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to }).click();
    try {
      await running.engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
      await shot('nu');
      // what the panels gave yesterday, quarter by quarter, counts in the look back
      await page.getByRole('button', { name: /^Vandaag tot nu/ }).click();
      await expect(page.getByRole('listitem').filter({ hasText: 'Je zon' })).toContainText('scheelde');
      await shot('gisteren');
      await page.getByRole('button', { name: 'Terug naar Nu' }).click();
      await go('Apparaten');
      await page.locator('.list').getByRole('button', { name: /^Zonnepanelen/ }).click();
      await expect(page.getByText('SolarEdge, via internet')).toBeVisible();
      await shot('apparaat');
      expect(edge.requests.every((r) => r.startsWith('GET') || r === 'POST /oauth2/token')).toBe(true);
    } finally {
      Date.now = clock;
      server.closeAllConnections();
      server.close();
      await running.stop();
      await Promise.all([home.close(), edge.close()]);
    }
  });
}
