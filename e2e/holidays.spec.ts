import { expect, test, type Page } from '@playwright/test';
import type { State } from '../shared/types.ts';

/** The example home on a day of the year, with the weather of an example day. */
async function open(page: Page, day: string, hour: number, example: string) {
  await page.request.put('/api/demo', { data: { day: example, hour } });
  const now = Date.parse(`${day}T${String(hour).padStart(2, '0')}:00:00+01:00`);
  await page.route('**/api/state', async (route) => {
    const state = (await (await route.fetch()).json()) as State, by = now - state.now;
    // every moment in it moves along, so prices and weather still belong to this day
    const moved = JSON.parse(JSON.stringify(state), (_, v: unknown) => (typeof v === 'number' && v > 1e12 ? v + by : v)) as State;
    await route.fulfill({ json: { ...moved, demo: { ...state.demo!, dated: true } } });
  });
  await page.goto('/');
  await expect(page.locator('.dial .label').first()).toBeVisible();
}
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(1200); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };

test.use({ deviceScaleFactor: 2 });

for (const [name, width, height] of [['tablet', 1007, 601], ['phone', 390, 844]] as const) {
  test(`decorates the drawing on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, '2027-12-05', 20, 'nacht');
    await expect(page.locator('.saint')).toBeVisible();
    // his mitre stays below the label with the price
    const saint = (await page.locator('.saint').boundingBox())!;
    for (const label of await page.locator('.dial .label').all()) {
      const box = (await label.boundingBox())!;
      expect(box.y + box.height <= saint.y + 1 || box.x + box.width <= saint.x || box.x >= saint.x + saint.width).toBe(true);
    }
    await shot(page, `sinterklaas-${name}`);
    await page.unrouteAll();
    await open(page, '2027-12-25', 19, 'gewoon');
    await expect(page.locator('.fir')).toBeVisible();
    await expect(page.locator('.saint')).toHaveCount(0);
    await shot(page, `kerst-${name}`);
    await page.unrouteAll();
    await open(page, '2027-12-25', 11, 'gewoon');
    await shot(page, `kerst-dag-${name}`);
    await page.unrouteAll();
    await open(page, '2027-03-28', 11, 'gewoon');
    await expect(page.locator('.hare')).toBeVisible();
    await expect(page.locator('.fir')).toHaveCount(0);
    await shot(page, `pasen-${name}`);
    await page.unrouteAll();
    await open(page, '2027-02-10', 11, 'gewoon');
    await expect(page.locator('.festive')).toHaveCount(0);
  });

  test(`lets Father Christmas fly over now and then on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.clock.install({ time: Date.parse('2027-12-25T19:09:55+01:00') });
    await open(page, '2027-12-25', 19, 'gewoon');
    await expect(page.locator('.sleigh')).toHaveCount(0);
    await page.clock.runFor(5500);
    const sleigh = page.locator('.sleigh');
    await expect(sleigh).toHaveCount(1);
    // halfway, where the clock is, he is above it
    await sleigh.evaluate((e) => { for (const a of e.getAnimations()) { a.pause(); a.currentTime = 7600; } });
    const box = (await sleigh.boundingBox())!, ring = Math.min(...(await page.locator('.dial path[data-band]').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().top))));
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(ring + 2);
    await shot(page, `arrenslee-${name}`);
    await sleigh.evaluate((e) => { for (const a of e.getAnimations()) { a.currentTime = 17_900; a.play(); } });
    await expect(sleigh).toHaveCount(0);
  });
}

test('stays still for who wants no movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: Date.parse('2027-12-25T19:01:00+01:00') });
  await open(page, '2027-12-25', 19, 'gewoon');
  await page.clock.runFor(11 * 60_000);
  await expect(page.locator('.fir')).toBeVisible();
  await expect(page.locator('.sleigh')).toHaveCount(0);
});
