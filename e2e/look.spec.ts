import { expect, test, type Page } from '@playwright/test';
import { group } from './group.ts';

test.afterEach(async ({ request }) => { await request.put('/api/settings', { data: { look: 'dark' } }); });

/** Words that stand out too little from what is behind them. Leaves out what is off, and words on a picture or gradient. */
const faint = (page: Page) => page.evaluate(() => {
  const parse = (c: string) => { const [r = 0, g = 0, b = 0, a = 1] = c.match(/[\d.]+/g)!.map(Number); return { rgb: [r, g, b], a }; };
  const bright = (rgb: number[]) => { const [r, g, b] = rgb.map((v) => (v / 255 > 0.04045 ? ((v / 255 + 0.055) / 1.055) ** 2.4 : v / 255 / 12.92)) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const over = (top: { rgb: number[]; a: number }, under: number[]) => top.rgb.map((v, i) => v * top.a + under[i]! * (1 - top.a));
  return [...document.querySelectorAll<HTMLElement>('.tablet *')].flatMap((e) => {
    const text = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join(' ').trim() || (e instanceof HTMLInputElement && e.type === 'text' ? e.value : '');
    if (!text || !e.getClientRects().length || e.closest(':disabled, .sky, .dial, [aria-pressed="false"]')) return [];
    const layers = [];
    for (let up: Element | null = e; up; up = up.parentElement) { const s = getComputedStyle(up); if (s.backgroundImage !== 'none') return []; const c = parse(s.backgroundColor); layers.push(c); if (c.a === 1) break; }
    const behind = layers.reverse().reduce((under, c) => over(c, under), [255, 255, 255]), a = bright(over(parse(getComputedStyle(e).color), behind)), b = bright(behind), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    return ratio < 4.5 ? [`${text.slice(0, 40)} ${ratio.toFixed(1)}`] : [];
  });
});

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`is dark on every screen until someone chooses light, on a ${name}`, async ({ page }) => {
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/weergave-${name}-${what}.png` }); };
    const go = (screen: string) => page.getByRole('navigation').getByRole('button', { name: screen }).click();
    const behind = () => page.locator('.tablet').evaluate((e) => getComputedStyle(e).backgroundColor);
    await page.setViewportSize({ width, height });
    await page.request.put('/api/demo', { data: { day: 'gewoon', hour: 14 } });
    await page.goto('/');
    await expect(page.locator('.dial')).toBeVisible();
    for (const [look, label, color] of [['donker', 'Donker', 'rgb(20, 22, 27)'], ['licht', 'Licht', 'rgb(255, 255, 255)']] as const) {
      await go('Instellingen');
      // on a wall every group is looked at, a phone shows the same words
      if (name === 'wall') for (const one of await page.locator('.group').all()) { await one.click(); expect(await faint(page), `${await one.innerText()}, ${look}`).toEqual([]); }
      await group(page, 'Scherm');
      const choice = page.getByRole('group', { name: 'Weergave' }).getByRole('button', { name: label });
      if (look === 'licht') await choice.click();
      await expect(choice).toHaveAttribute('aria-pressed', 'true');
      for (const screen of ['Instellingen', 'Prijzen', 'Apparaten']) {
        await go(screen);
        expect(await behind(), screen).toBe(color);
        expect(await faint(page), `${screen}, ${look}`).toEqual([]);
        await shot(`${look}-${screen.toLowerCase()}`);
      }
    }
    // it is kept, also for the other screens in the house
    await page.reload();
    await go('Prijzen');
    expect(await behind()).toBe('rgb(255, 255, 255)');
  });
}

test('the settings name where the prices and the weather come from, with their licence', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button', { name: 'Instellingen' }).click();
  await group(page, 'WattF zelf');
  const origins = page.locator('.origins');
  await origins.scrollIntoViewIfNeeded();
  await expect(origins).toContainText('SMARD.de');
  await expect(origins.getByRole('link', { name: 'Open-Meteo' })).toHaveAttribute('href', 'https://open-meteo.com');
  await expect(origins.getByRole('link', { name: 'CC BY 4.0' })).toBeVisible();
});
