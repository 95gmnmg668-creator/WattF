import { expect, test, type Page } from '@playwright/test';
import { group } from './group.ts';

const settings = async (page: Page) => { await page.getByRole('navigation').getByRole('button', { name: 'Instellingen' }).click(); await group(page, 'Scherm'); };

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`an OLED screen goes black when nobody touches it, on a ${name}`, async ({ page }) => {
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/oled-${name}-${what}.png` }); };
    const rest = page.getByRole('button', { name: 'Zet het scherm weer aan' }), toggle = page.getByRole('switch', { name: 'OLED-scherm beschermen' });
    await page.clock.install();
    await page.setViewportSize({ width, height });
    await page.request.put('/api/demo', { data: { day: 'gewoon', hour: 18 } });
    await page.goto('/');
    await expect(page.locator('.dial')).toBeVisible();

    // off until someone asks for it
    await page.clock.fastForward('06:00');
    await expect(page.locator('.dial')).toBeVisible();
    await expect(rest).toHaveCount(0);

    await settings(page);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    if (process.env.SHOTS) await page.waitForTimeout(400);
    await shot('instelling');
    const under = (await toggle.boundingBox())!;
    expect(under.width).toBeGreaterThan(40);
    await page.clock.fastForward('04:00');
    await page.mouse.move(200, 200);
    await page.clock.fastForward('04:00');
    await expect(rest).toHaveCount(0);
    await page.clock.fastForward('01:30');
    await expect(rest).toContainText('Kosten per uur');
    await expect(page.locator('.tablet')).toBeHidden();
    await shot('zwart');
    const box = (await rest.locator('span').first().boundingBox())!;
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height).toBe(true);

    // the first touch only wakes it: the switch under the finger stays as it was
    await page.mouse.click(under.x + under.width / 2, under.y + under.height / 2);
    await expect(rest).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-checked', 'true');

    // the same words as on the clock: feeding in costs money here
    await page.request.put('/api/demo', { data: { day: 'zon', hour: 13 } });
    await page.clock.fastForward('05:30');
    await page.clock.runFor(6000);
    await expect(rest).toContainText('Verlies per uur');
    await expect(rest).not.toContainText('-');
    await rest.click();

    // this screen remembers it
    await page.reload();
    await expect(page.locator('.dial')).toBeVisible();
    await page.clock.fastForward('05:30');
    await expect(rest).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(rest).toHaveCount(0);
  });
}
