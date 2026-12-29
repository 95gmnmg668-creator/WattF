import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { readLogbook, type Entry } from '../server/logbook.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';
import { group } from './group.ts';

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

test.describe('the last week', () => {
  test.use({ deviceScaleFactor: 2 });
  for (const [name, width, height] of [['tablet', 1280, 800], ['phone', 390, 844]] as const) {
    test(`shows what stands out and copies it for Claude, on a ${name}`, async ({ page }) => {
      const home = await startFakeHome(() => houseAt(13, { temperature: 7, sun: 0 })), dir = mkdtempSync(join(tmpdir(), 'wattf-')), midnight = startOfDay(Date.now());
      mkdirSync(join(dir, 'logboek'));
      const keep = (list: Entry[]) => { for (const e of list) writeFileSync(join(dir, 'logboek', `${localDate(e.at)}.jsonl`), `${JSON.stringify(e)}\n`, { flag: 'a' }); };
      const day = (n: number, hour: number) => midnight - n * 24 * HOUR + hour * HOUR;
      keep([{ at: day(9, 12), what: 'start', about: 'wattf' }]);
      for (const n of [5, 3, 1]) keep([{ at: day(n, 2.5), what: 'lost', about: 'grid', text: 'geen antwoord' }, { at: day(n, 3.2), what: 'back', about: 'grid', minutes: 40 }]);
      keep([{ at: day(2, 20), what: 'error', about: 'screen', text: 'TypeError: proef' }, { at: day(1, 23), what: 'stop', about: 'wattf' }]);
      const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources: {
        market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, () => 0.12), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(midnight - 24 * HOUR, 240)
      } });
      const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
      try {
        await page.setViewportSize({ width, height });
        await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
        await page.getByRole('navigation').getByRole('button', { name: 'Instellingen' }).click();
        await group(page, 'WattF zelf');
        await page.locator('.row').filter({ hasText: 'Logboek' }).getByRole('button', { name: 'Bekijk' }).click();
        await expect(page.getByRole('heading', { name: 'Slimme meter viel 3 keer weg.' })).toBeVisible();
        await expect(page.locator('.lesson p').first()).toHaveText('Samen 2 uur, vooral tussen 2 en 4 uur.');
        await expect(page.locator('.logbook li').first().locator('.bad')).toHaveCount(3);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/logboek-${name}.png` });
        await page.getByRole('button', { name: 'Kopieer voor Claude' }).click();
        await expect(page.getByRole('button', { name: 'Gekopieerd' })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        // what was copied, pasted into an ordinary field
        await page.evaluate(() => { const t = document.createElement('textarea'); t.id = 'plak'; t.style.cssText = 'position:fixed;top:0;left:0;z-index:99'; document.body.append(t); t.focus(); });
        await page.keyboard.press('ControlOrMeta+V');
        await expect(page.locator('#plak')).toHaveValue(/Slimme meter: 3 keer weg[^]*Regel voor regel[^]*lost grid geen antwoord/);
        await page.evaluate(() => document.getElementById('plak')!.remove());
        await page.getByRole('button', { name: 'Terug naar Instellingen' }).click();
        await expect(page.getByText('Reservekopie', { exact: true })).toBeVisible();
      } finally {
        await page.close();
        server.closeAllConnections();
        server.close();
        await running.stop();
        await home.close();
      }
    });
  }
});
