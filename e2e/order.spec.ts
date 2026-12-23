import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens } from '../server/tokens.ts';
import { daikinToken, startDaikin } from '../tests/daikin.ts';
import { startTelevision } from '../tests/television.ts';

/** Longer than a row needs to come loose. */
const PRESS = 550;
const names = (page: Page) => page.locator('.item > button strong').allTextContents();
/** The devices that can only be looked at. In the example home only the televisions can be operated. */
const looking = (page: Page) => page.locator('h2:has-text("Alleen lezen") ~ .item > button strong').allTextContents();
const show = async (page: Page) => { await page.goto('/'); await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click(); };
const middle = async (page: Page, name: string) => { const b = (await page.locator('.item > button').filter({ has: page.getByText(name, { exact: true }) }).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2, height: b.height }; };
const saved = async (page: Page) => ((await (await page.request.get('/api/state')).json()) as { settings: { deviceOrder: string[] } }).settings.deviceOrder;

test.beforeEach(async ({ request }) => {
  await request.put('/api/settings', { data: { deviceOrder: [] } });
  await request.put('/api/demo', { data: { day: 'gewoon', hour: 14 } });
});
test.afterEach(async ({ request }) => { await request.put('/api/settings', { data: { deviceOrder: [] } }); });

/** A real finger: the browser itself decides whether it scrolls or drags. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y: y! }] });
  return {
    async drag(x: number, from: number, to: number, rest = PRESS) { await send('touchStart', x, from); await page.waitForTimeout(rest); for (let i = 1; i <= 12; i++) { await send('touchMove', x, from + ((to - from) * i) / 12); await page.waitForTimeout(16); } },
    up: () => send('touchEnd'), cancel: () => send('touchCancel')
  };
}

for (const [name, width, height] of [['wall', 1280, 800], ['tablet', 960, 600], ['phone', 390, 844]] as const) {
  test.describe(`on a ${name}`, () => {
    test.use({ hasTouch: true, viewport: { width, height }, deviceScaleFactor: 2 });
    test('drags a device to another place with a finger, and keeps it there', async ({ page }) => {
      await show(page);
      const before = await looking(page), [first, , third] = before as [string, string, string], touch = await finger(page);
      const from = await middle(page, third), to = await middle(page, first);
      await touch.drag(from.x, from.y, to.y - 4);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/volgorde-${name}.png` });
      await touch.up();
      const after = [third, ...before.filter((n) => n !== third)];
      await expect.poll(() => looking(page)).toEqual(after);
      await expect.poll(async () => (await saved(page)).length).toBe((await names(page)).length);
      await page.reload();
      await show(page);
      expect(await looking(page)).toEqual(after);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
    test('scrolls along to the end of the list', async ({ page }) => {
      await show(page);
      const before = await looking(page), touch = await finger(page), from = await middle(page, before[0]!);
      const edge = await page.evaluate(() => { const list = document.querySelector('.list')!, box = (getComputedStyle(list).overflowY === 'auto' ? list : list.parentElement!).getBoundingClientRect(); return Math.min(innerHeight, box.bottom) - 6; });
      await touch.drag(from.x, from.y, edge);
      // the last device has made room and stands above the one that is dragged
      const last = page.locator('.item').last(), above = async () => (await page.locator('[data-dragged]').boundingBox())!.y - (await last.boundingBox())!.y;
      await expect.poll(above, { timeout: 10_000 }).toBeGreaterThan(20);
      await page.waitForTimeout(300);
      await touch.up();
      await expect.poll(async () => (await looking(page)).at(-1)).toBe(before[0]);
    });
    test('puts everything back when the drag is broken off, and opens on a tap', async ({ page }) => {
      await show(page);
      const before = await names(page), touch = await finger(page), from = await middle(page, before[1]!);
      await touch.drag(from.x, from.y, from.y + from.height * 3);
      await touch.cancel();
      await expect(page.locator('[data-dragged]')).toHaveCount(0);
      expect(await names(page)).toEqual(before);
      await page.touchscreen.tap(from.x, from.y);
      await expect(page.locator('.item').nth(1).getByRole('button').first()).toHaveAttribute(name === 'phone' ? 'aria-expanded' : 'aria-pressed', 'true');
      expect(await names(page)).toEqual(before);
      expect(await saved(page)).toEqual([]);
    });
  });
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('closes the open device and keeps the row under the finger', async ({ page }) => {
    await show(page);
    const before = await names(page), touch = await finger(page);
    await page.locator('.item').nth(1).getByRole('button').first().click();
    await expect(page.locator('.detail')).toHaveCount(1);
    await page.locator('.item').nth(3).scrollIntoViewIfNeeded();
    const from = await middle(page, before[3]!);
    await touch.drag(from.x, from.y, from.y - 20);
    await expect(page.locator('.detail')).toHaveCount(0);
    const row = (await page.locator('[data-dragged]').boundingBox())!;
    // the list cannot begin below its own top, so near the start the row may be higher than the finger
    expect(row.y).toBeLessThanOrEqual(from.y);
    await touch.up();
    // letting go of the row does not open it
    await page.waitForTimeout(400);
    await expect(page.locator('.detail')).toHaveCount(0);
  });
  test('still scrolls when a finger moves over the names', async ({ page }) => {
    await show(page);
    const before = await names(page), touch = await finger(page);
    await touch.drag(80, 600, 200, 0);
    await touch.up();
    await expect.poll(() => page.locator('.devices').evaluate((e) => e.scrollTop)).toBeGreaterThan(100);
    expect(await names(page)).toEqual(before);
  });
});

test('moves with a mouse and with the keyboard, and keeps the open device open', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await show(page);
  const before = await looking(page), [a, b, c] = before as [string, string, string], heading = page.locator('.detail h1'), open = await heading.textContent();
  const from = await middle(page, a), to = await middle(page, c);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  expect((await looking(page)).slice(0, 3)).toEqual([b, c, a]);
  await expect(heading).toHaveText(open!);
  const row = page.locator('.item > button').filter({ has: page.getByText(a, { exact: true }) });
  await row.click();
  await expect(heading).toHaveText(a);
  await page.keyboard.press('Alt+ArrowUp');
  await page.keyboard.press('Alt+ArrowUp');
  await expect(row).toBeFocused();
  await expect(page.locator('.list [role=status]')).toHaveText(`${a}, plaats 1 van ${before.length}`);
  await expect.poll(() => looking(page)).toEqual(before);
});

test('keeps what can only be looked at below, until someone may operate it', async ({ page }) => {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), daikin = await startDaikin(), tv = await startTelevision(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  const tokens = fileTokens(join(dir, 'tokens.json')), host = (home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host;
  tokens.set('onecta', daikinToken());
  tokens.set('webos:127.0.0.1', { access: 'sleutel', refresh: '', expires: 0 });
  const running = await startMeter(host, { dir, boiler: daikin.options, tvs: [{ ...tv.address, name: 'Tv woonkamer', control: true }] });
  const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    const look = async () => { await page.goto(url); await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click(); };
    await look();
    await expect.poll(async () => (await names(page)).slice(0, 2)).toEqual(['Tv woonkamer', 'Slimme meter']);
    expect(await looking(page)).toContain('Boiler');
    // even when it is dragged as high as it goes
    const from = await middle(page, 'Boiler');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, 5, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await names(page)).slice(0, 3)).toEqual(['Tv woonkamer', 'Boiler', 'Slimme meter']);
    await page.request.put(`${url}/api/settings`, { data: { operateDaikin: true } });
    await look();
    await expect.poll(() => looking(page)).not.toContain('Boiler');
    expect((await names(page)).slice(0, 3).sort()).toEqual(['Boiler', 'Tv woonkamer', 'Verwarming']);
  } finally { server.closeAllConnections(); server.close(); await running.stop(); tv.close(); await daikin.close(); await home.close(); }
});
