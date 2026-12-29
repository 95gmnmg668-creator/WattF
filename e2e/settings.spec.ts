import { expect, test } from '@playwright/test';
import { group } from './group.ts';

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`shows the settings in groups and finds one, on a ${name}`, async ({ page }) => {
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/instellingen-${name}-${what}.png` }); };
    const rows = page.locator('.settings .row'), field = page.getByRole('textbox', { name: 'Zoek een instelling' }), start = page.getByRole('button', { name: 'Zoek een instelling' });
    await page.setViewportSize({ width, height });
    await page.request.put('/api/demo', { data: { day: null, hour: null } });
    await page.goto('/');
    await page.getByRole('navigation').getByRole('button', { name: 'Instellingen' }).click();
    await shot('groepen');
    await expect(rows.filter({ visible: true })).toHaveCount(name === 'wall' ? 4 : 0);
    await group(page, 'Vaatwasser');
    await expect(rows.filter({ visible: true }).first()).toContainText('Vaatwasser klaar voor');
    await shot('groep');
    if (name === 'phone') await page.getByRole('button', { name: 'Vaatwasser', exact: true }).click();

    // an iPhone only opens its keyboard when the field has the focus before the tap is over
    expect(await start.evaluate((e: HTMLElement) => { e.click(); return document.activeElement?.getAttribute('aria-label') + document.activeElement!.tagName; })).toBe('Zoek een instellingINPUT');
    await page.keyboard.type('’s nachts');
    await expect(rows.first()).toContainText(/nachts/i);
    await field.fill('thema');
    await expect(rows).toHaveCount(1);
    await shot('gevonden');

    // a row stays when a tap changes its words
    await field.fill('dezelfde uur');
    await expect(rows).toHaveCount(0);
    await field.fill('opslag');
    await page.getByLabel('Energiecontract').selectOption('fixed');
    await expect(page.getByText('Elk uur dezelfde prijs.')).toBeVisible();

    await field.fill('xyzzy');
    await expect(page.getByText('Geen instelling gevonden.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Stop met zoeken' }).click();
    await expect(field).toHaveCount(0);
    await expect(page.locator('.group').first()).toBeVisible();
    await page.request.put('/api/settings', { data: { contract: 'anwb' } });
  });
}
