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
  await page.getByRole('button', { name: 'Bekijk de hemel' }).click();
  const space = page.getByRole('region', { name: 'Zonnestelsel' });
  // first the sky as it is above you, and from there you fly to it
  await expect(space.getByRole('heading', { name: 'Boven je hoofd' })).toBeVisible();
  await space.getByRole('button', { name: 'Mars' }).click({ timeout: 40_000 });
  await expect(space.getByRole('heading', { name: 'Mars' })).toBeVisible();
  await space.getByRole('button', { name: 'Jupiter' }).click();
  await space.getByRole('button', { name: 'Vlieg erheen' }).click();
  await expect(space).toContainText('Te zien tot', { timeout: 20_000 });
  await space.getByRole('button', { name: 'Saturnus' }).click();
  await expect(space.getByRole('heading', { name: 'Saturnus' })).toBeVisible();
  await space.getByRole('button', { name: 'Zonnestelsel' }).click();
  await expect(space.getByRole('heading', { name: 'Zonnestelsel van nu' })).toBeVisible();
  await expect(space).toContainText('CC BY 4.0');
  await space.getByRole('button', { name: 'Hemel' }).click();
  await expect(space.getByRole('heading', { name: 'Boven je hoofd' })).toBeVisible();
  await space.getByRole('button', { name: 'Sluiten' }).click();
  await expect(page.locator('.dial')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a moon next to a planet is shown from the side, with the real distances', async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.setFixedTime(new Date('2026-12-27T22:00:00Z'));
  await page.request.put('/api/demo', { data: { day: 'nacht', hour: 23 } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Jupiter vlak bij de maan' }).click();
  await page.getByRole('button', { name: 'Bekijk de hemel' }).click();
  const space = page.getByRole('region', { name: 'Zonnestelsel' });
  await space.getByRole('button', { name: 'Bekijk vanuit de ruimte' }).click({ timeout: 40_000 });
  await expect(space.getByRole('heading', { name: 'Samenstand' })).toBeVisible({ timeout: 20_000 });
  await expect(space).toContainText('miljoen km');
  await space.getByRole('button', { name: 'Hemel' }).click();
  await expect(space.getByRole('heading', { name: 'Maan en Jupiter' })).toBeVisible();
});

test('famous spacecraft stand with their planets, and Voyager 1 looks back at home', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await evening(page);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  await page.getByRole('button', { name: 'Bekijk de hemel' }).click();
  const space = page.getByRole('region', { name: 'Zonnestelsel' });
  await space.getByRole('button', { name: 'Zonnestelsel' }).click({ timeout: 40_000 });
  await space.getByRole('button', { name: 'Ruimtevaart' }).click({ timeout: 30_000 });
  await space.getByRole('button', { name: 'Cassini' }).click();
  await expect(space.getByRole('heading', { name: 'Cassini' })).toBeVisible({ timeout: 20_000 });
  await expect(space).toContainText('Hij bestaat niet meer');
  await space.getByRole('button', { name: 'Voyager 1' }).click();
  await expect(space.getByRole('heading', { name: 'Voyager 1' })).toBeVisible({ timeout: 20_000 });
  await expect(space).toContainText('26 miljard km');
  await expect(space).toContainText('Model: NASA');
  await space.getByRole('button', { name: 'Kijk terug naar huis' }).click();
  await space.getByRole('button', { name: 'Zonnestelsel' }).click();
  await expect(space.getByRole('heading', { name: 'Zonnestelsel van nu' })).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test('the card with the words slides down until only the name is left', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await evening(page);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  await page.getByRole('button', { name: 'Bekijk de hemel' }).click();
  const space = page.getByRole('region', { name: 'Zonnestelsel' }), card = space.locator('.about'), high = async () => (await card.boundingBox())!.height;
  await space.getByRole('button', { name: 'Zonnestelsel' }).click({ timeout: 40_000 });
  // still on the way up: this comes right after it
  await space.getByRole('button', { name: 'Saturnus' }).click({ timeout: 30_000 });
  await expect(space.getByText('Nu van ons vandaan')).toBeVisible({ timeout: 30_000 });
  await expect(space.getByRole('button', { name: 'Verberg de uitleg' })).toBeVisible({ timeout: 20_000 });
  await expect.poll(high).toBeGreaterThan(180);
  // slide it
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 16);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 40, { steps: 8 });
  await page.mouse.up();
  await expect.poll(high).toBeLessThan(100);
  await expect(space.getByRole('heading', { name: 'Saturnus' })).toBeVisible();
  // it stays down for the next one, and a tap brings it back; so does the keyboard
  await space.getByRole('button', { name: 'Mars', exact: true }).click();
  await expect(space.getByRole('heading', { name: 'Mars' })).toBeVisible();
  await space.getByRole('button', { name: 'Toon de uitleg' }).click();
  await expect.poll(high).toBeGreaterThan(180);
  await space.getByRole('button', { name: 'Verberg de uitleg' }).press('Enter');
  await expect.poll(high).toBeLessThan(100);
});

test('what is far away unfolds and can be looked at', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await evening(page);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  await page.getByRole('button', { name: 'Bekijk de hemel' }).click();
  const space = page.getByRole('region', { name: 'Zonnestelsel' });
  await expect(space.getByRole('button', { name: 'Neptunus' })).toBeVisible({ timeout: 40_000 });
  await space.getByRole('button', { name: 'Ver weg' }).click();
  await space.getByRole('button', { name: 'Andromedastelsel' }).click();
  await expect(space.getByRole('heading', { name: 'Andromedastelsel' })).toBeVisible();
  await expect(space).toContainText('CC BY 3.0');
  // who made the picture stays in view when only the name is left
  await space.getByRole('button', { name: 'Verberg de uitleg' }).press('Enter');
  await expect(space.locator('.about:not(.old) .by')).toBeVisible();
  await expect(space.locator('.about:not(.old) .by')).toContainText('CC BY 3.0');
  await space.getByRole('button', { name: 'Planeten' }).click();
  await space.getByRole('button', { name: 'Venus' }).click();
  await expect(space).toContainText('komt op om');
  expect(errors).toEqual([]);
});

test('when the system takes the graphics chip away it starts again, and the second time the flat screen opens', async ({ page }) => {
  test.setTimeout(90_000);
  await evening(page);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  await page.getByRole('button', { name: 'Bekijk de hemel' }).click();
  const space = page.getByRole('region', { name: 'Zonnestelsel' }), lose = () => space.locator('canvas').evaluate((c: HTMLCanvasElement) => c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect(page.locator('.space.ready')).toBeVisible({ timeout: 40_000 });
  await lose();
  await expect(page.locator('.space:not(.ready)')).toBeVisible();
  await expect(page.locator('.space.ready')).toBeVisible({ timeout: 40_000 });
  expect(await space.locator('canvas').evaluate((c: HTMLCanvasElement) => c.getContext('webgl2')!.isContextLost())).toBe(false);
  await lose();
  await expect(page.locator('.gaze')).toContainText('Jupiter');
});

test('without 3D the flat screen with the same planet opens', async ({ page }) => {
  await page.addInitScript(() => { const old = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) { return kind.startsWith('webgl') ? null : (old as (...a: unknown[]) => unknown).call(this, kind, ...more); } as typeof old; });
  await evening(page);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  await page.getByRole('button', { name: 'Bekijk de hemel' }).click();
  await expect(page.locator('.gaze')).toContainText('Jupiter');
});

test('from the sky above you straight to Artemis II, and along with it around the moon', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await evening(page);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  await page.getByRole('button', { name: 'Bekijk de hemel' }).click();
  const space = page.getByRole('region', { name: 'Zonnestelsel' });
  await expect(space.getByRole('button', { name: /^Zon op \d\d:\d\d$/ })).toBeVisible({ timeout: 40_000 });
  await space.getByRole('button', { name: 'Ruimtevaart' }).click({ timeout: 30_000 });
  await space.getByRole('button', { name: 'Artemis II' }).click();
  await expect(space).toContainText('406.772 km', { timeout: 30_000 });
  await expect(async () => {
    // on a slow test machine it can already be on its way before the words say so
    const along = space.getByRole('button', { name: 'Vlieg het rondje mee' });
    if (await along.isVisible()) await along.click({ timeout: 1000 });
    await expect(space).toContainText(/\d+ van 10/, { timeout: 4000 });
  }).toPass({ timeout: 40_000 });
  await space.getByRole('button', { name: 'Stop de vlucht' }).click();
  await expect(space.getByRole('button', { name: 'Vlieg het rondje mee' })).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test('the space station tells when it comes over your own town', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // an example orbit: the real one comes from outside
  await page.route('**/api/station', (route) => route.fulfill({ json: { place: { lat: 52.1, lon: 5.2 }, orbit: { EPOCH: '2027-01-02T00:00:00', MEAN_MOTION: 15.49, ECCENTRICITY: 0.0004, INCLINATION: 51.63, RA_OF_ASC_NODE: 320, ARG_OF_PERICENTER: 90, MEAN_ANOMALY: 270, BSTAR: 0.0002, MEAN_MOTION_DOT: 0.0001, MEAN_MOTION_DDOT: 0 } } }));
  await evening(page);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  await page.getByRole('button', { name: 'Bekijk de hemel' }).click();
  const space = page.getByRole('region', { name: 'Zonnestelsel' });
  await space.getByRole('button', { name: 'Ruimtevaart' }).click({ timeout: 40_000 });
  await space.getByRole('button', { name: 'ISS' }).click();
  await expect(space).toContainText('Kijk morgenavond om 17:33 naar het westen', { timeout: 30_000 });
  await expect(space).toContainText('CelesTrak');
  await space.getByRole('button', { name: 'Hubble' }).click();
  await expect(space.getByRole('heading', { name: 'Hubble' })).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test('the calendar shows what is coming and explains it in the solar system', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 390, height: 844 });
  await evening(page);
  await page.getByRole('button', { name: 'Jupiter is goed te zien' }).click();
  await page.getByRole('button', { name: 'Binnenkort aan de hemel' }).click();
  const almanac = page.getByRole('region', { name: 'Binnenkort aan de hemel' });
  await expect(almanac.getByRole('button', { name: 'Zonsverduistering' })).toContainText('10:09 tot 12:04');
  await almanac.getByRole('tab', { name: 'Zeldzaam' }).click();
  await expect(almanac.getByRole('link', { name: 'Uitleg bij ESA' })).toHaveAttribute('href', /esa\.int/);
  await almanac.getByRole('tab', { name: 'Voorbeelden' }).click();
  await almanac.getByRole('button', { name: 'Totale maansverduistering' }).click();
  const story = page.getByRole('region', { name: 'Totale maansverduistering' }), time = story.getByRole('slider', { name: 'Tijd' });
  await expect(page.locator('.story.ready')).toBeVisible({ timeout: 40_000 });
  await time.fill('0');
  await expect(story).toContainText('31 december om 17:51');
  await expect(story.getByRole('button', { name: 'Speel af' })).toBeVisible();
  await story.getByRole('button', { name: 'Kalender' }).click();
  await expect(story).toHaveCount(0);
  await almanac.getByRole('button', { name: 'Sluiten' }).click();
  await expect(almanac).toHaveCount(0);
  await expect(page.locator('.dial')).toBeVisible();
  expect(errors).toEqual([]);
});
