import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { readLogbook } from '../server/logbook.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';

test('an error on a screen ends up in the logbook, once', async ({ page }) => {
  const home = await startFakeHome(() => houseAt(13, { temperature: 7, sun: 0 })), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources: {
    market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(startOfDay(Date.now(), -1), 240)
  } });
  const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    await expect(page.getByRole('navigation')).toBeVisible();
    const sent = page.waitForResponse('**/api/oops');
    await page.evaluate(() => { const fail = () => { throw new TypeError('proef'); }; setTimeout(fail); setTimeout(fail, 50); void Promise.reject(new Error('Failed to fetch')); });
    expect((await sent).status()).toBe(200);
    await page.waitForTimeout(300);
  } finally {
    await page.close();
    server.closeAllConnections();
    server.close();
    await running.stop();
    await home.close();
  }
  const errors = readLogbook(dir).filter((e) => e.what === 'error');
  expect(errors).toMatchObject([{ about: 'screen', text: expect.stringMatching(/^TypeError: proef/) }]);
  expect(JSON.stringify(errors)).not.toContain('127.0.0.1');
});
