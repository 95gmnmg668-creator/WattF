import { expect, test, type Page } from '@playwright/test';
import type { State } from '../shared/types.ts';

const MIDNIGHT = Date.parse('2027-01-01T00:00:00+01:00');

/** An example evening on which it is so many seconds before midnight on New Year's Eve when the page opens. */
async function open(page: Page, seconds: number) {
  await page.request.put('/api/demo', { data: { day: 'nacht', hour: 23.75 } });
  let began: number | null = null;
  await page.route('**/api/state', async (route) => {
    const state = (await (await route.fetch()).json()) as State;
    began ??= Date.now();
    await route.fulfill({ json: { ...state, now: MIDNIGHT - seconds * 1000 + Date.now() - began } });
  });
  await page.goto('/');
}

for (const [name, width, height] of [['tablet', 1280, 800], ['phone', 390, 844], ['phone on its side', 844, 390]] as const) {
  test(`counts down to the new year on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, 13);
    const timer = page.getByRole('timer');
    await expect(timer).toHaveAccessibleName(/^Nog 1\d seconden tot 2027$/);
    for (const text of await timer.locator('text').all()) {
      const box = (await text.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    await expect(timer).toHaveAccessibleName('Nog 1 seconde tot 2027', { timeout: 15_000 });
    await expect(page.getByRole('img', { name: 'Gelukkig nieuwjaar, het is 2027' })).toBeVisible();
    // the tails of the g and the j stay well above the year
    const gap = await page.getByRole('img', { name: /Gelukkig nieuwjaar/ }).evaluate((svg) => {
      const pen = document.createElement('canvas').getContext('2d')!;
      const [wish, year] = [...svg.querySelectorAll('text')].map((t) => {
        const { fontWeight, fontSize, fontFamily } = getComputedStyle(t);
        pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
        const m = pen.measureText(t.textContent!), y = Number(t.getAttribute('y'));
        return { top: y - m.actualBoundingBoxAscent, bottom: y + m.actualBoundingBoxDescent };
      });
      return year!.top - wish!.bottom;
    });
    expect(gap).toBeGreaterThan(30);
  });
}

test('starts by itself from another screen, which can still be opened', async ({ page }) => {
  await open(page, 66);
  const nav = page.getByRole('navigation');
  await nav.getByRole('button', { name: 'Prijzen' }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await expect(page.getByRole('timer')).toBeVisible({ timeout: 10_000 });
  await nav.getByRole('button', { name: 'Prijzen' }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await expect(page.getByRole('timer')).toHaveCount(0);
  await nav.getByRole('button', { name: 'Nu' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
});

test('goes back to the costs after a minute', async ({ page }) => {
  await open(page, -57);
  await expect(page.getByRole('img', { name: /Gelukkig nieuwjaar/ })).toBeVisible();
  await expect(page.locator('.dial .label').first()).toBeVisible({ timeout: 10_000 });
});
