import { expect, test } from '@playwright/test';
import { group } from './group.ts';

test.afterEach(async ({ request }) => { await request.put('/api/settings', { data: { place: null } }); });

for (const [name, width, height] of [['tablet', 960, 600], ['phone', 390, 844]] as const) {
  test.describe(`on a ${name}`, () => {
    test.use({ hasTouch: true, viewport: { width, height }, deviceScaleFactor: 2 });
    test('finds a small town and remembers it', async ({ page, request }) => {
      test.setTimeout(60_000);
      await request.put('/api/demo', { data: { day: null, hour: null } });
      await page.goto('/');
      await page.getByRole('navigation').getByRole('button', { name: 'Instellingen' }).click();
      await group(page, 'Weer');
      const field = page.getByRole('combobox', { name: 'Weer van' }), options = page.getByRole('listbox', { name: 'Gevonden plaatsen' }).getByRole('option');
      await expect(field).toHaveValue('Midden van Nederland');
      await field.tap();
      await field.fill('hoorn');
      await expect(options).toHaveCount(6);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
      // the choice shows at once, also when the weather service is slow
      await page.route('**/api/settings', async (route) => { await new Promise((done) => setTimeout(done, 3000)); await route.continue(); });
      const answered = page.waitForResponse('**/api/settings', { timeout: 25_000 });
      await options.filter({ hasText: 'Hoorn (Fryslân)' }).tap();
      await expect(field).toHaveValue('Hoorn (Fryslân)', { timeout: 1000 });
      await answered;
      await page.unroute('**/api/settings');
      await expect(field).toHaveValue('Hoorn (Fryslân)');
      await expect(options).toHaveCount(0);
      await page.reload();
      await page.getByRole('navigation').getByRole('button', { name: 'Instellingen' }).click();
      await group(page, 'Weer');
      await expect(field).toHaveValue('Hoorn (Fryslân)');

      // leaving without a choice changes nothing
      await field.fill('qqq');
      await expect(page.getByText('Geen plaats gevonden.')).toBeVisible();
      await field.press('Escape');
      await expect(field).toHaveValue('Hoorn (Fryslân)');

      await field.focus();
      await field.fill('zwol');
      await field.press('Enter');
      await expect(field).toHaveValue('Zwolle');
      await field.tap();
      await options.filter({ hasText: 'Midden van Nederland' }).tap();
      await expect(field).toHaveValue('Midden van Nederland');
    });
  });
}
