import { expect, test, type Page } from '@playwright/test';

// drawn by the processor, because a test machine has no graphics chip
test.use({ viewport: { width: 1005, height: 600 }, launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

async function evening(page: Page) {
  await page.clock.setFixedTime(new Date('2027-01-08T21:30:00Z'));
  await page.request.put('/api/demo', { data: { day: 'nacht', hour: 22.5 } });
  await page.goto('/');
}

test('a tap on the small planet flies into the solar system and back to the costs', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await evening(page);
  await expect(page.locator('.space')).toHaveCount(0);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  const space = page.getByRole('region', { name: 'Zonnestelsel' });
  await expect(space.getByRole('heading', { name: 'Jupiter' })).toBeVisible({ timeout: 40_000 });
  await expect(space).toContainText('Te zien tot');
  await space.getByRole('button', { name: 'Saturnus' }).click();
  await expect(space.getByRole('heading', { name: 'Saturnus' })).toBeVisible();
  await space.getByRole('button', { name: 'Zonnestelsel' }).click();
  await expect(space.getByRole('heading', { name: 'Zonnestelsel van nu' })).toBeVisible();
  await expect(space).toContainText('CC BY 4.0');
  // three quick taps on the title bring you to a certain ship, and it leaves when you do
  // tapped inside the page, because a slow test machine takes too long between separate clicks
  await space.getByRole('heading', { name: 'Zonnestelsel van nu' }).evaluate((title) => { for (let i = 0; i < 3; i++) (title as HTMLElement).click(); });
  await expect(space.getByRole('heading', { name: 'Zwaluw' })).toBeVisible();
  await space.getByRole('button', { name: 'Zonnestelsel' }).click();
  await expect(space.getByRole('heading', { name: 'Zonnestelsel van nu' })).toBeVisible();
  await space.getByRole('button', { name: 'Sluiten' }).click();
  await expect(page.locator('.dial')).toBeVisible();
  expect(errors).toEqual([]);
});

test('without 3D the flat screen with the same planet opens', async ({ page }) => {
  await page.addInitScript(() => { const old = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) { return kind.startsWith('webgl') ? null : (old as (...a: unknown[]) => unknown).call(this, kind, ...more); } as typeof old; });
  await evening(page);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  await expect(page.locator('.gaze')).toContainText('Jupiter');
});
