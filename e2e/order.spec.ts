import { expect, test, type Page } from '@playwright/test';

const names = (page: Page) => page.locator('.item > button:first-child strong').allTextContents();
const show = async (page: Page) => { await page.goto('/'); await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click(); };
const middle = async (page: Page, name: string) => { const b = (await page.getByRole('button', { name: `Verplaats ${name}`, exact: true }).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2, height: b.height }; };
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
    async drag(x: number, from: number, to: number) { await send('touchStart', x, from); for (let i = 1; i <= 12; i++) { await send('touchMove', x, from + ((to - from) * i) / 12); await page.waitForTimeout(16); } },
    up: () => send('touchEnd'), cancel: () => send('touchCancel')
  };
}

for (const [name, width, height] of [['wall', 1280, 800], ['tablet', 960, 600], ['phone', 390, 844]] as const) {
  test.describe(`on a ${name}`, () => {
    test.use({ hasTouch: true, viewport: { width, height }, deviceScaleFactor: 2 });
    test('drags a device to another place with a finger, and keeps it there', async ({ page }) => {
      await show(page);
      const before = await names(page), [first, , third] = before as [string, string, string], touch = await finger(page);
      const from = await middle(page, third), to = await middle(page, first);
      await touch.drag(from.x, from.y, to.y - 4);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/volgorde-${name}.png` });
      await touch.up();
      const after = [third, ...before.filter((n) => n !== third)];
      await expect.poll(() => names(page)).toEqual(after);
      await expect.poll(async () => (await saved(page)).length).toBe(before.length);
      await page.reload();
      await show(page);
      expect(await names(page)).toEqual(after);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
    test('scrolls along to the end of the list', async ({ page }) => {
      await show(page);
      const before = await names(page), touch = await finger(page), from = await middle(page, before[0]!);
      const edge = await page.evaluate(() => { const list = document.querySelector('.list')!, box = (getComputedStyle(list).overflowY === 'auto' ? list : list.parentElement!).getBoundingClientRect(); return Math.min(innerHeight, box.bottom) - 6; });
      await touch.drag(from.x, from.y, edge);
      const last = page.locator('.rest');
      await expect.poll(async () => (await last.boundingBox())!.y, { timeout: 10_000 }).toBeLessThan(edge);
      await page.waitForTimeout(300);
      await touch.up();
      await expect.poll(async () => (await names(page)).at(-1)).toBe(before[0]);
    });
    test('puts everything back when the drag is broken off, and does nothing on a tap', async ({ page }) => {
      await show(page);
      const before = await names(page), touch = await finger(page), from = await middle(page, before[1]!);
      await touch.drag(from.x, from.y, from.y + from.height * 3);
      await touch.cancel();
      await expect(page.locator('[data-dragged]')).toHaveCount(0);
      expect(await names(page)).toEqual(before);
      await page.touchscreen.tap(from.x, from.y);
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
    const grip = page.getByRole('button', { name: `Verplaats ${before[3]!}`, exact: true });
    await grip.scrollIntoViewIfNeeded();
    const from = await middle(page, before[3]!);
    await touch.drag(from.x, from.y, from.y - 20);
    await expect(page.locator('.detail')).toHaveCount(0);
    const row = (await page.locator('[data-dragged]').boundingBox())!;
    // the list cannot begin below its own top, so near the start the row may be higher than the finger
    expect(row.y).toBeLessThanOrEqual(from.y);
    await touch.cancel();
  });
  test('still scrolls when a finger moves over the names', async ({ page }) => {
    await show(page);
    const before = await names(page), touch = await finger(page);
    await touch.drag(80, 600, 200);
    await touch.up();
    await expect.poll(() => page.locator('.devices').evaluate((e) => e.scrollTop)).toBeGreaterThan(100);
    expect(await names(page)).toEqual(before);
  });
});

test('moves with a mouse and with the arrow keys, and keeps the open device open', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await show(page);
  const before = await names(page), [a, b, c] = before as [string, string, string], heading = page.locator('.detail h1');
  await expect(heading).toHaveText(a);
  const from = await middle(page, a), to = await middle(page, c);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  expect((await names(page)).slice(0, 3)).toEqual([b, c, a]);
  await expect(heading).toHaveText(a);
  const grip = page.getByRole('button', { name: `Verplaats ${a}`, exact: true });
  await grip.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(grip).toBeFocused();
  await expect(page.locator('.list [role=status]')).toHaveText(`${a}, plaats 1 van ${before.length}`);
  await expect.poll(() => names(page)).toEqual(before);
  await expect.poll(async () => (await saved(page)).length).toBe(before.length);
});
