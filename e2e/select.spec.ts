import { expect, test, type Page } from '@playwright/test';

/** Drags over the whole box and gives back the words that were selected on the way. */
const drag = async (page: Page, selector: string) => {
  const box = (await page.locator(selector).boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, box.y + box.height - 2, { steps: 5 });
  await page.mouse.up();
  return page.evaluate(() => getSelection()!.toString().trim());
};

test('a finger on the first screen or the menu selects no words', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('.dial')).toBeVisible();
  expect(await drag(page, '.tablet')).toBe('');

  // the menu is the same on the other screens
  await page.getByRole('navigation').getByRole('button', { name: 'Prijzen' }).click();
  await expect(page.locator('.dial')).toHaveCount(0);
  expect(await drag(page, 'nav')).toBe('');
});
