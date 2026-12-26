import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { market, weather } from '../tests/helpers.ts';

test.use({ deviceScaleFactor: 2 });
test.afterEach(async ({ request }) => { await request.put('/api/settings', { data: { look: 'dark' } }); });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`looks back at yesterday on a ${name}`, async ({ page }) => {
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/recap-${name}-${what}.png` }); };
    await page.setViewportSize({ width, height });
    await page.request.put('/api/demo', { data: { day: 'gewoon', hour: 14 } });
    await page.goto('/');
    const line = page.locator('.yesterday');
    await expect(line).toHaveText(/^Tot 14:0\d €/);
    await line.scrollIntoViewIfNeeded();
    // one line, so that it does not push the advice up, also on a dear day
    const [now, then] = (await line.textContent())!.match(/€\d+,\d\d/g)!;
    const say = (texts: string[]) => line.locator('strong').evaluateAll((all, t) => { all.forEach((e, i) => { e.textContent = t[i]!; }); }, texts);
    await say(['±\u00a0€12,68', '±\u00a0€13,24']);
    expect((await line.locator('.both').boundingBox())!.height).toBeLessThan(30);
    expect(await line.evaluate((e) => e.getBoundingClientRect().right - e.parentElement!.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
    await say([now!, then!]);
    const bar = (await page.locator('.agenda').boundingBox())!, box = (await line.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
    await shot('nu');
    await line.click();
    const day = page.getByRole('region', { name: 'Wat gisteren kostte' });
    const compare = page.getByRole('region', { name: 'Vandaag tegenover gisteren' });
    await expect(compare.getByRole('listitem').filter({ hasText: 'Vandaag' })).toContainText(now!);
    await expect(compare.getByRole('listitem').filter({ hasText: 'Gisteren' })).toContainText(then!);
    await expect(compare).toContainText('verbruikt');
    await expect(day.getByText('gisteren, de hele dag')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'De droger had het druk.' })).toBeVisible();
    await expect(day.getByRole('listitem').filter({ hasText: 'Overig' })).toContainText('niet te zien');
    // nothing sticks out sideways
    expect(await page.evaluate(() => [...document.querySelectorAll('.recap, .recap *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').length)).toBe(0);
    await shot('donker');
    await page.getByText('Het totaal is gemeten').scrollIntoViewIfNeeded();
    await expect(page.getByText('Het totaal is gemeten')).toBeInViewport();
    await shot('onderaan');
    await page.request.put('/api/settings', { data: { look: 'light' } });
    await expect.poll(() => page.locator('.tablet').evaluate((e) => getComputedStyle(e).backgroundColor), { timeout: 15_000 }).toBe('rgb(255, 255, 255)');
    await shot('licht');
    await page.getByRole('button', { name: 'Terug naar Nu' }).click();
    await expect(page.locator('.dial')).toBeVisible();
  });
}

test('at home it only shows what is known', async ({ page }) => {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), dir = mkdtempSync(join(tmpdir(), 'wattf-')), midnight = startOfDay(Date.now(), -1), date = localDate(midnight);
  const quarters = [];
  for (let start = midnight; start < startOfDay(Date.now()); start += HOUR / 4) quarters.push({ start, imported: 0.2, exported: 0, sun: null, gap: false });
  for (const part of ['history', 'usage']) mkdirSync(join(dir, part));
  writeFileSync(join(dir, 'history', `${date}.json`), JSON.stringify({ quarters }));
  const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24) };
  const open = async () => {
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources }), server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    await page.getByRole('button', { name: /^Gisteren (±\s)?€/ }).click();
    return async () => { server.closeAllConnections(); server.close(); await running.stop(); };
  };
  // the day after updating: a total, and nothing about the devices yet
  const close = await open();
  await expect(page.getByRole('heading', { name: 'Dit kostte je stroom.' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Wat gisteren kostte' }).getByRole('listitem')).toHaveCount(1);
  await close();
  const kwh = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [midnight + 18 * HOUR + (i * HOUR) / 4, 0.7]));
  writeFileSync(join(dir, 'usage', `${date}.json`), JSON.stringify({ devices: { dryer: { kwh: {}, seen: 0, on: 0, rooms: {}, told: null, runs: [{ start: midnight + 18 * HOUR, end: midnight + 19 * HOUR, kwh, begun: true, done: true }] } } }));
  const again = await open();
  await expect(page.getByRole('heading', { name: 'De droger sprong eruit.' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Droger' })).toContainText('1 beurt');
  await again();
  await home.close();
});
