import { expect, test, type Page } from '@playwright/test';
import type { State } from '../shared/types.ts';

/** Shows an example day at an hour with a chosen power, by changing what the server says. */
async function show(page: Page, hour: number, change: (s: State) => void, day = 'gewoon') {
  await page.unroute('**/api/state').catch(() => undefined);
  await page.request.put('/api/demo', { data: { day, hour } });
  await page.route('**/api/state', async (route) => {
    const state = (await (await route.fetch()).json()) as State;
    change(state);
    await route.fulfill({ json: state });
  });
  await page.goto('/');
  await expect(page.locator('.dial .label').first()).toBeVisible();
}

/** Names of the parts of the clock that touch each other, measured in the drawing itself. */
const clashes = (page: Page) => page.evaluate(() => {
  const svg = document.querySelector<SVGSVGElement>('.dial > svg[role=img]')!, found: string[] = [];
  const px = svg.getBoundingClientRect(), scale = 540 / px.width;
  const box = (e: Element) => { const r = e.getBoundingClientRect(); return { l: (r.left - px.left) * scale, r: (r.right - px.left) * scale, t: (r.top - px.top) * scale, b: (r.bottom - px.top) * scale }; };
  const texts = [...svg.querySelectorAll(':scope > text, .key > text, :scope > .outside')].map((e) => {
    const b = box(e), size = e.tagName === 'text' ? parseFloat(getComputedStyle(e).fontSize) : 0, middle = (b.t + b.b) / 2;
    // the box of a text is higher than its letters
    return { name: e.textContent || 'weer', l: b.l, r: b.r, t: size ? middle - size * 0.36 : b.t, b: size ? middle + size * 0.36 : b.b };
  });
  // with the ring of the panels there is less room
  const room = svg.querySelector('.use.sun') ? 134 : 148;
  for (const t of texts) {
    // corners of round shapes count as if they were square
    const far = Math.max(...[t.l, t.r].flatMap((x) => [t.t, t.b].map((y) => Math.hypot(x - 270, y - 270))));
    if (far > (room - (t.name === 'weer' ? 2 : 4))) found.push(`${t.name} tegen de ring (${far.toFixed(0)})`);
  }
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => { if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) found.push(`${a.name} over ${b.name}`); }));
  const labels = [...svg.querySelectorAll('.label rect')].map(box);
  for (const name of ['sun', 'moon']) {
    const e = document.querySelector<SVGGElement>(`.scene .${name}`)!;
    if (Number(e.style.opacity) === 0) continue;
    const g = box(e.querySelector('circle')!), x = (g.l + g.r) / 2, y = (g.t + g.b) / 2;
    // a label has round ends
    for (const l of labels) if (Math.hypot(Math.max(l.l + 21 - x, 0, x - l.r + 21), y - (l.t + l.b) / 2) < (g.r - g.l) / 2 + 20) found.push(`${name} achter een label`);
  }
  return found;
});

test.describe('the clock', () => {
  test('marks the most expensive hours, on a cheap day too, and nothing on a flat day', async ({ page }) => {
    await show(page, 14, () => undefined, 'zon');
    await expect(page.locator('.dial .crest')).toHaveCount(1);
    await show(page, 14, (s) => { s.prices = s.prices.map((p) => ({ ...p, buy: 0.2 })); }, 'zon');
    await expect(page.locator('.dial .crest')).toHaveCount(0);
  });

  test('shows what the panels give in a ring of its own, gone when they give nothing', async ({ page }) => {
    const panels = (watts: number, upTo?: number) => (s: State) => { s.devices.find((d) => d.kind === 'solar')!.report = { activity: 'running', power: { value: watts, quality: 'measured' }, upTo }; };
    const ring = page.locator('.dial .use.sun'), zon = page.locator('.dial .key').filter({ hasText: 'Zon' });
    await show(page, 13, panels(2500));
    await expect(ring).toHaveAttribute('stroke-dasharray', '50.0 200');
    await expect(zon).toContainText('2,5 kW');
    // a later hour is an estimate of the use only
    await page.locator('.turn').press('ArrowRight');
    await expect(ring).toHaveCount(0);
    // at home SolarEdge tells it afterwards, so only the meter is certain
    await show(page, 13, (s) => { panels(9000, s.now - 1_200_000)(s); s.use = null; s.net = -1500; });
    await expect(ring).toHaveAttribute('stroke-dasharray', '100.0 200');
    await expect(page.locator('.dial .key').filter({ hasText: 'Net' })).toContainText('1,5 kW');
    await expect(page.locator('.dial > svg[role=img]')).toHaveAttribute('aria-label', /Naar het net 1,5 kW\. De zonnepanelen leveren rond 9 kW|Naar het net 1,5 kW\. De zonnepanelen leveren rond 9,0 kW/);
    await show(page, 13, panels(0));
    await expect(ring).toHaveCount(0);
    await expect(zon).toHaveCount(0);
  });

  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

  for (const [width, height] of [[960, 600], [1440, 900], [390, 844]] as const) {
    test(`keeps its parts apart at any power on ${width} by ${height}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      for (const net of [true, false]) for (const watts of [0, 300, 900, 1500, 2100, 2500, 2700, 2900, 3000, 3100, 3200, 3300, 3400, 3600, 4000, 4500, 5000, 12_300, ...(net ? [-900, -2900, -3100, -3300, -12_300] : [])]) {
        await show(page, 11.13, (s) => {
          s.net = watts;
          s.use = net ? null : watts;
          // the widest number of the panels
          s.devices.find((d) => d.kind === 'solar')!.report.power = { value: watts === 300 ? 0 : 12_300, quality: 'measured' };
          // the widest line: an estimated price
          if (watts % 200) s.prices = s.prices.map((p) => ({ ...p, known: false }));
        });
        expect(await clashes(page), `${watts} watt`).toEqual([]);
      }
    });
    test(`keeps sun and moon clear of the labels all day on ${width} by ${height}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      // a short and a long day
      for (const day of ['gewoon', 'zon']) for (let hour = 0; hour < 24; hour += 0.75) {
        await show(page, hour, () => undefined, day);
        expect(await clashes(page), `${day}, ${hour} uur`).toEqual([]);
        const turn = page.locator('.turn');
        for (const step of [1, 3]) {
          for (let i = 0; i < step; i++) await turn.press('ArrowRight');
          expect(await clashes(page), `${day}, ${hour} uur, ${step} verder`).toEqual([]);
        }
      }
    });
  }
});
