import { expect, test } from '@playwright/test';

// drawn by the processor, because a test machine has no graphics chip
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

for (const [name, width, height] of [['wall', 1005, 600], ['phone', 390, 844]] as const) {
  test(`the weather is always there and leads to the sky, also under clouds by day, on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.request.put('/api/demo', { data: { day: 'regen', hour: 15 } });
    await page.goto('/');
    const sign = page.getByRole('button', { name: 'Weer: 9°, regen' });
    await expect(sign).toBeVisible();
    await expect(page.locator('.planet')).toHaveCount(0);
    // nothing to tap lies on top of something else
    const boxes = await page.locator('.asker, .weather-sign, .next').evaluateAll((all) => all.map((e) => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom }; }));
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    await sign.click();
    const panel = page.getByRole('region', { name: 'Weer' });
    await expect(panel.getByRole('heading')).toHaveText('9°, regen');
    await expect(panel.getByRole('listitem')).toHaveCount(5);
    // it never covers the house or the costs
    await expect(page.locator('.dial')).toBeVisible();
    await panel.getByRole('button', { name: 'Sluiten' }).click();
    await expect(panel).toHaveCount(0);
    await sign.click();
    await panel.getByRole('button', { name: 'Bekijk de hemel' }).click();
    const sky = page.getByRole('region', { name: 'Zonnestelsel' });
    await expect(sky.getByRole('heading', { name: 'Boven je hoofd' })).toBeVisible();
    await expect(sky.getByRole('button', { name: 'Vlieg erheen' })).toBeVisible({ timeout: 40_000 });
    await sky.getByRole('button', { name: 'Sluiten' }).click();
    await expect(sign).toBeVisible();
  });
}
