import { expect, test } from '@playwright/test';

// drawn by the processor, because a test machine has no graphics chip
test.use({ launchOptions: { executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

for (const [name, width, height] of [['wall', 1005, 600], ['phone', 390, 844]] as const) {
  test(`the weather and the sky are always there, also under clouds by day, on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.request.put('/api/demo', { data: { day: 'regen', hour: 15 } });
    await page.goto('/');
    const sign = page.getByRole('button', { name: 'Weer: 9°, regen' });
    await expect(sign).toBeVisible();
    // nothing to tap lies on top of something else
    const boxes = await page.locator('.asker, .weather-sign, .planet, .next').evaluateAll((all) => all.map((e) => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom }; }));
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    await sign.click();
    const panel = page.getByRole('region', { name: 'Weer' });
    await expect(panel.getByRole('heading')).toHaveText('9°, regen');
    await expect(panel.getByRole('listitem')).toHaveCount(5);
    // it never covers the house or the costs
    await expect(page.locator('.dial')).toBeVisible();
    await panel.getByRole('button', { name: 'Sluiten' }).click();
    await expect(panel).toHaveCount(0);
    await expect(page.locator('.planet')).not.toHaveClass(/special/);
    await page.getByRole('button', { name: 'Hemel', exact: true }).click();
    const above = page.getByRole('region', { name: 'Hemel' });
    await expect(above).toContainText('Er hangen nu wolken voor.');
    await expect(page.locator('.dial')).toBeVisible();
    await above.getByRole('button', { name: 'Bekijk de hemel' }).click();
    const sky = page.getByRole('region', { name: 'Zonnestelsel' });
    await expect(sky.getByRole('heading', { name: 'Boven je hoofd' })).toBeVisible();
    // with two of them close together, which depends on today's sky, the button has the other name
    await expect(sky.getByRole('button', { name: /Vlieg erheen|Bekijk vanuit de ruimte/ })).toBeVisible({ timeout: 40_000 });
    await sky.getByRole('button', { name: 'Sluiten' }).click();
    await expect(sign).toBeVisible();
  });
}

test('the button to the sky looks different when something special is going on', async ({ page }) => {
  await page.request.put('/api/demo', { data: { day: 'nacht', hour: 22.5 } });
  await page.clock.setFixedTime(new Date('2027-01-08T21:30:00Z'));
  await page.goto('/');
  await expect(page.locator('.planet > svg')).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-12-27T21:30:00Z'));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Jupiter vlak bij de maan' })).toHaveClass(/special/);
  await expect(page.locator('.planet > svg')).toHaveCount(0);
  await page.getByRole('button', { name: 'Jupiter vlak bij de maan' }).click();
  await expect(page.getByRole('region', { name: 'Hemel' }).getByRole('listitem').first()).toContainText('Maan');
});

test('the price beside the dial stays clear of the round buttons on a phone, at any hour', async ({ page }) => {
  for (const [width, height] of [[390, 844], [360, 640]] as const) {
    await page.setViewportSize({ width, height });
    for (const hour of [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 14]) {
      await page.request.put('/api/demo', { data: { day: 'gewoon', hour } });
      await page.goto('/');
      const label = (await page.locator('.dial .label rect').first().boundingBox())!;
      for (const button of await page.locator('.asker, .weather-sign, .planet').all()) {
        const b = (await button.boundingBox())!;
        expect(label.x + label.width <= b.x || label.y >= b.y + b.height || label.y + label.height <= b.y, `${width} wide, ${hour} hours`).toBe(true);
      }
    }
  }
});
