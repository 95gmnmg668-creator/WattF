import { expect, test, type Page } from '@playwright/test';
import { group } from './group.ts';

const go = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name }).click();
const day = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test.beforeEach(async ({ page, request }) => {
  await request.put('/api/settings', { data: { contract: 'anwb', home: true, worthDay: 0.2, dishwasherReady: 7, dishwasherNight: false, tipsOff: [], roomNames: {} } });
  await request.put('/api/demo', { data: { day: null, hour: null } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading')).toBeVisible();
});

test('shows a very expensive peak, what it costs and what to do', async ({ page }) => {
  await day(page, 'Koud en mistig');
  await expect(page.getByText('Zeer dure piek tot 00:00')).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Wacht met je / })).toBeVisible();
  await expect(page.locator('.versus').first()).toContainText('€2,98');
  await expect(page.locator('[data-band="zeer-duur"]').first()).toBeAttached();
});

test('says at the bottom left which version this is', async ({ page }) => {
  await expect(page.locator('.source')).toContainText(/Versie \d+ [a-z]+ \d\d:\d\d/);
});

test('turns around on a sunny day', async ({ page }) => {
  await day(page, 'Veel zon');
  await expect(page.getByRole('heading', { name: 'Zet nu alles aan. Je hebt zon over.' })).toBeVisible();
  await expect(page.locator('.versus').first()).toContainText('Gratis');
});

test('moves through the day with the slider', async ({ page }) => {
  await day(page, 'Gewone dag');
  await page.locator('.demobar').getByRole('slider').fill('21.5');
  await expect(page.getByText('Kamer A en Kamer B hebben het licht nog aan.')).toBeVisible();
  await page.getByRole('button', { name: 'Regel ik' }).click();
  await expect(page.getByText('hebben het licht nog aan')).toHaveCount(0);
});

test('reads like an ordinary clock', async ({ page }) => {
  await day(page, 'Veel zon');
  await expect(page.locator('.dial .time')).toHaveText('13:00');
  const middle = async (what: string) => { const b = (await page.locator('.dial').getByText(what, { exact: true }).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
  const label = async () => { const b = (await page.locator('.dial .hand text').boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };
  await expect(page.locator('.dial .hand text')).toHaveText(/^nu €\d,\d\d$/);
  const [top, right, bottom, left, nu] = [await middle('12'), await middle('3'), await middle('6'), await middle('9'), await label()];
  expect(right[0]).toBeGreaterThan(top[0]);
  expect(left[0]).toBeLessThan(top[0]);
  expect(bottom[1]).toBeGreaterThan(top[1]);
  expect(Math.abs(right[1] - left[1])).toBeLessThan(2);
  // one o'clock: "nu" stands between 12 and 3
  expect(nu[0]).toBeGreaterThan(top[0]);
  expect(nu[0]).toBeLessThan(right[0]);
  expect(nu[1]).toBeLessThan(right[1]);
});

test('shows what an hour costs under a finger that follows the ring', async ({ page }) => {
  await day(page, 'Veel zon');
  await expect(page.getByText('Geen piek, duurst om 19:00')).toBeVisible();
  // the last three hours stay, with less emphasis
  await expect(page.locator('.dial .passed')).toHaveCount(3);
  // also without a peak the dearest hour is clearly thicker than the cheapest
  const thickness = await page.locator('.dial [data-size]').evaluateAll((all) => all.map((e) => Number(e.getAttribute('data-size'))));
  expect(Math.max(...thickness)).toBeGreaterThan(3 * Math.min(...thickness));
  const box = (await page.locator('.dial').boundingBox())!, time = page.locator('.dial .time');
  const to = (hour: number) => page.mouse.move(box.x + box.width / 2 + Math.sin((hour * Math.PI) / 6) * box.width * 0.37, box.y + box.height / 2 - Math.cos((hour * Math.PI) / 6) * box.width * 0.37);
  await to(3.5);
  await page.mouse.down();
  await expect(time).toHaveText('15:00 tot 16:00');
  for (const hour of [5, 6.5]) await to(hour);
  // the background goes along: a low sun at six
  await expect(page.locator('.sky')).toHaveAttribute('data-look', 'low');
  await expect(page.locator('.window.lit')).toHaveCount(0);
  await to(7.5);
  await expect(time).toHaveText('19:00 tot 20:00');
  await expect(page.locator('.dial')).toContainText('Kosten per uur');
  // dark, so a light goes on
  await expect(page.locator('.window.lit')).toHaveCount(2);
  // past the last hour it stays there, instead of starting again at now
  for (const hour of [9, 11, 12.5, 14, 15]) await to(hour);
  await expect(time).toHaveText('21:00 tot 22:00');
  await page.mouse.up();
  await expect(time).toHaveText('13:00', { timeout: 8000 });
  await expect(page.locator('.sky')).toHaveAttribute('data-look', 'clear');
  // back at now: lamps are on in two rooms
  await expect(page.locator('.window.lit')).toHaveCount(2);
});

test('follows the weather outside', async ({ page }) => {
  await day(page, 'Nacht');
  // the moon in the sky and the one in the clock are equally full
  await expect(page.locator('[data-lit]')).toHaveCount(2);
  const lit = await page.locator('[data-lit]').evaluateAll((all) => all.map((e) => e.getAttribute('data-lit')));
  expect(lit[0]).toBe(lit[1]);
  const sky = page.locator('.sky');
  await expect(sky).toHaveAttribute('data-look', 'night');
  for (const [name, look] of [['Veel zon', 'clear'], ['Gewone dag', 'cloudy'], ['Koud en mistig', 'fog'], ['Regen', 'rain']] as const) {
    await day(page, name);
    await expect(sky).toHaveAttribute('data-look', look);
  }
});

test('names a room after a person', async ({ page }) => {
  await day(page, 'Gewone dag');
  await go(page, 'Apparaten');
  await page.getByRole('button', { name: /^Verlichting/ }).click();
  await page.getByLabel('Kamer A is van').fill('Robin');
  await page.getByLabel('Kamer A is van').press('Enter');
  await page.locator('.demobar').getByRole('slider').fill('21.5');
  await go(page, 'Nu');
  await expect(page.getByText('Robin en Kamer B')).toBeVisible();
});

test('lists every device, and says what is unknown', async ({ page }) => {
  await go(page, 'Apparaten');
  await expect(page.locator('.list .item')).toHaveCount(20);
  await page.getByRole('button', { name: /^Airfryer/ }).click();
  await expect(page.locator('.detail')).toContainText('Niet gekoppeld');
  await page.getByRole('button', { name: /^Vaatwasser/ }).click();
  await expect(page.locator('.detail')).toContainText('Home Connect, nagebootst');
});

test('calculates with another contract', async ({ page }) => {
  await day(page, 'Koud en mistig');
  await go(page, 'Instellingen');
  await group(page, 'Stroom');
  await page.getByLabel('Energiecontract').selectOption('fixed');
  await expect(page.getByText('Vast tarief per kWh')).toBeVisible();
  await go(page, 'Nu');
  await expect(page.getByText('Geen piek op komst')).toBeVisible();
});

test('names the origin of the tariffs and shows the hour under the finger', async ({ page }) => {
  await day(page, 'Gewone dag');
  await go(page, 'Prijzen');
  await expect(page.getByText('verzonnen tarieven').first()).toBeVisible();
  const chart = page.getByRole('img', { name: /^Vandaag/ }), box = (await chart.boundingBox())!;
  await chart.hover({ position: { x: (box.width * 18.5) / 24, y: box.height / 2 } });
  await expect(page.locator('output').first()).toHaveText(/^18:00 €\d,\d\d$/);
});

test('shows the tariff of now and of the hour under the finger on the first screen', async ({ page }) => {
  await day(page, 'Gewone dag');
  await go(page, 'Nu');
  const rate = page.locator('.dial .label').last(), now = await rate.textContent();
  expect(now).toMatch(/^nu €\d,\d\d$/);
  await page.getByRole('slider', { name: 'Bekijk een later uur' }).focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await expect(rate).not.toHaveText(now!);
});

test('shows the use of now in a ring of its own, and the expected use of a later hour', async ({ page }) => {
  await day(page, 'Koud en mistig');
  await expect(page.locator('.dial .key').filter({ hasText: 'Verbruik' })).toContainText('2,2 kW');
  const length = async () => Number.parseFloat((await page.locator('.dial .use').first().getAttribute('stroke-dasharray'))!), now = await length();
  expect(now).toBeCloseTo(43.5, 0);
  await page.getByRole('slider', { name: 'Bekijk een later uur' }).focus();
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(length).toBeLessThan(now);
});

test('gives one tip at a time, with the best moment for the dishwasher', async ({ page }) => {
  await day(page, 'Gewone dag');
  const heading = page.locator('.advice').getByRole('heading'), next = page.getByRole('button', { name: 'Volgende tip' });
  await expect(heading).toHaveText(/^Zet je vaatwasser (morgen )?om \d\d:00 aan\.$/);
  await expect(page.getByText(/^Dat scheelt €0,\d\d\. Nu mag ook\.$/)).toBeVisible();
  await expect(page.locator('.versus')).toHaveCount(2);
  // a few cents on hot water are not worth a tip, a dear evening is
  await day(page, 'Koud en mistig');
  for (let i = 0; i < 4 && !(await heading.innerText()).includes('boiler'); i++) await next.click();
  await expect(heading).toHaveText(/^Laat je boiler (morgen )?om \d\d:00 opwarmen\.$/);
  await expect(page.getByText(/^Dat scheelt €0,\d\d\. Tot dan heb je naar schatting genoeg warm water\.$/)).toBeVisible();
});

test('says when it is a good moment to shower', async ({ page }) => {
  // the imagined boiler warms up at fixed hours and has too little hot water left by noon, so the answer is filled in here
  await page.route('**/api/state', async (route) => {
    const state = await (await route.fetch()).json();
    await route.fulfill({ json: { ...state, shower: { now: 0.11, later: 0.25, at: state.now + 3_600_000 } } });
  });
  await day(page, 'Gewone dag');
  const heading = page.locator('.advice').getByRole('heading'), next = page.getByRole('button', { name: 'Volgende tip' });
  for (let i = 0; i < 5 && !(await heading.innerText()).includes('douchen'); i++) await next.click();
  await expect(heading).toHaveText('Dit is een goed moment om te douchen.');
  await expect(page.getByText(/^Om \d\d:\d\d kost dat ongeveer €0,14 meer\.$/)).toBeVisible();
  await expect(page.locator('.versus')).toHaveCount(2);
});

test('reminds someone of an appointment, below what it costs', async ({ page }) => {
  await day(page, 'Veel zon');
  await expect(page.locator('.agenda')).toHaveText('Robin, je moet om 14:30 naar de kapper.');
  await day(page, 'Nacht');
  await expect(page.getByRole('list', { name: 'Agenda' })).toHaveCount(0);
});

test('asks before the heating changes, and takes no for an answer', async ({ page }) => {
  await day(page, 'Gewone dag');
  const heading = page.locator('.advice').getByRole('heading'), next = page.getByRole('button', { name: 'Volgende tip' });
  const find = async (text: RegExp) => { for (let i = 0; i < 4 && !text.test(await heading.innerText()); i++) await next.click(); await expect(heading).toHaveText(text); };
  await find(/^Mag het van \d\d:00 tot \d\d:00 een halve graad warmer\?$/);
  await expect(page.getByText('Zonder ja verandert er niets.')).toBeVisible();
  await page.getByRole('button', { name: 'Ja, doe maar' }).click();
  // what is agreed asks for nothing any more: one quiet line, and calling it off is with the device itself
  await expect(heading).not.toContainText('halve graad');
  await page.getByRole('list', { name: 'Gepland' }).getByRole('button', { name: /^Verwarming \d\d:00 tot \d\d:00 \+0,5 °C$/ }).click();
  await expect(page.locator('.detail').getByText(/^Van \d\d:00 tot \d\d:00 een halve graad warmer$/)).toBeVisible();
  await page.locator('.detail').getByRole('button', { name: 'Zeg af' }).click();
  await expect(page.locator('.detail').getByRole('button', { name: 'Zeg af' })).toHaveCount(0);
  await go(page, 'Nu');
  await expect(page.getByRole('list', { name: 'Gepland' })).toHaveCount(0);
  await find(/^Mag het van \d\d:00 tot \d\d:00 een halve graad warmer\?$/);
  await page.getByRole('button', { name: 'Nee', exact: true }).click();
  await expect(heading).not.toContainText('halve graad');
});

test('answers a typed question, and asks before the heating changes', async ({ page }) => {
  await day(page, 'Koud en mistig');
  await page.getByRole('button', { name: 'Vraag iets' }).click();
  const heading = page.locator('.advice').getByRole('heading');
  await page.getByRole('textbox', { name: 'Je vraag' }).fill('kan de was nu aan');
  await page.keyboard.press('Enter');
  await expect(heading).toHaveText(/^Liever .* De was kost nu /);
  await page.getByRole('button', { name: 'Waarom?' }).click();
  await expect(heading).toContainText('per kilowattuur');
  const say = async (text: string) => { await page.getByRole('textbox', { name: 'Je vraag' }).fill(text); await page.getByRole('button', { name: 'Vraag', exact: true }).click(); };
  await say('kan het wat zuiniger');
  await expect(heading).toHaveText(/Mag het .* een halve graad koeler\?$/);
  await page.getByRole('button', { name: 'Ja', exact: true }).click();
  await expect(heading).toHaveText(/^Goed, zo doe ik het/);
  await expect(page.getByRole('button', { name: 'Ja', exact: true })).toHaveCount(0);
  await say('alle lichten uit');
  await expect(page.locator('.window.lit')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sluiten' }).click();
  await expect(heading).toHaveText(/^Wacht met je /);
});

test('opens device details below the device on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await go(page, 'Apparaten');
  await expect(page.locator('.detail')).toHaveCount(0);
  const boiler = page.getByRole('button', { name: /^Boiler/ });
  await boiler.click();
  await expect(page.getByRole('region', { name: 'Boiler' })).toContainText('Gelezen via');
  await boiler.click();
  await expect(page.locator('.detail')).toHaveCount(0);
});

test('keeps the choice of an example day readable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/');
  await go(page, 'Instellingen');
  await group(page, 'Scherm');
  for (const name of ['Gewone dag', 'Koud en mistig', 'Regen', 'Veel zon', 'Nacht', 'Vandaag']) {
    await day(page, name);
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('slider')).toHaveCount(name === 'Vandaag' ? 0 : 1);
    const cramped = await page.locator('.settings button').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent));
    expect(cramped, name).toEqual([]);
  }
});

test('shows what following a tip saved, once the dishwasher starts at the advised hour', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await request.put('/api/demo', { data: { day: 'mist', hour: 17.5 } });
  await page.goto('/');
  await go(page, 'Prijzen');
  const saved = page.getByRole('region', { name: 'Bespaard' });
  await expect(saved).toContainText('Vandaag bespaardNog niets');
  const { plan } = await (await request.get('/api/state')).json() as { plan: { tips: { id: string; at: number }[] } };
  const hour = Number(new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', hour: 'numeric' }).format(plan.tips.find((t) => t.id === 'dishwasher')!.at));
  await request.put('/api/demo', { data: { day: 'mist', hour: hour + 0.25 } });
  await request.post('/api/ask', { data: { text: 'zet de vaatwasser aan' } });
  await expect(saved).toContainText(/Vandaag bespaard€/, { timeout: 8000 });
});

test('can stand on the home screen of a phone', async ({ page, request }) => {
  await page.goto('/');
  const icon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'), manifest = await (await request.get('/wattf.webmanifest')).json() as { icons: { src: string }[] };
  for (const src of [icon!, ...manifest.icons.map((i) => i.src)]) expect((await request.get(src)).headers()['content-type'], src).toMatch(/^image\//);
});

test('says so when WattF stops answering', async ({ page }) => {
  await page.route('**/api/state', (r) => r.abort());
  await expect(page.getByRole('alert')).toHaveText('WattF antwoordt niet. Dit zijn oude gegevens.', { timeout: 8000 });
});

for (const [width, height] of [[960, 600], [1280, 800], [1024, 600], [800, 1280], [390, 844]] as const) {
  test(`fits a screen of ${width} by ${height}`, async ({ page }) => {
    await day(page, 'Gewone dag');
    await page.setViewportSize({ width, height });
    for (const screen of ['Nu', 'Apparaten', 'Prijzen', 'Instellingen']) {
      await go(page, screen);
      const outside = await page.evaluate(() => {
        const box = document.querySelector('.tablet')!.getBoundingClientRect();
        // the sky and the landscape are decoration that runs off the edge on purpose
        const wide = [...document.querySelectorAll('.row')].filter((e) => e.scrollWidth > e.clientWidth + 1).length;
        return wide + [...document.querySelectorAll('.tablet *')].filter((e) => !e.closest('.sky, .air, .scene')).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1); }).length;
      });
      expect(outside).toBe(0);
    }
  });
}

test('keeps saying that the dishwasher is full until someone empties it', async ({ page }) => {
  await page.clock.install();
  let finish: object | null = null, hours = 0;
  const taps: { action: string }[] = [];
  const full = () => { finish = { name: 'Vaatwasser', sure: true, seen: false, told: false }; hours = 0; };
  const answer = async () => {
    const state = await (await page.request.get('/api/state')).json() as { now: number; settings: object; bins: object };
    // in the evening the imagined household also has a bin to put outside
    return { ...state, bins: { ...state.bins, notice: null, back: null }, settings: { ...state.settings, unloader: 'Robin' }, finish: finish && { ...finish, at: state.now - hours * 3_600_000 - 60_000 } };
  };
  await page.route('**/api/state', async (route) => route.fulfill({ json: await answer() }));
  await page.route('**/api/finish', async (route) => {
    const tap = route.request().postDataJSON() as { action: string };
    taps.push(tap);
    if (tap.action === 'seen') { finish = { ...finish, seen: true }; hours = 4; } else finish = null;
    await route.fulfill({ json: await answer() });
  });
  for (const size of [{ width: 960, height: 600 }, { width: 390, height: 844 }]) {
    full();
    await page.setViewportSize(size);
    await page.reload();
    await expect(page.getByRole('status')).toContainText('Je vaatwasser is klaar.');
    await expect(page.getByRole('img', { name: 'Kijkt blij' })).toBeVisible();
    await page.getByRole('button', { name: 'Oké' }).click();
    await expect(page.getByRole('status')).toContainText('Schone vaat voor Robin');
    await expect(page.getByRole('status')).toContainText('Al 4 uur');
    await page.getByRole('button', { name: 'Uitgeruimd' }).click();
    await expect(page.getByRole('status')).toContainText('Ik wil de credits');
    // it goes away by itself after 20 seconds
    await page.clock.fastForward(21_000);
    await expect(page.getByRole('status')).toHaveCount(0);
  }
  expect(taps.map((t) => t.action)).toEqual(['seen', 'emptied', 'seen', 'emptied']);
  // a question that is still open must not outlive the test
  await page.unrouteAll({ behavior: 'wait' });
});

test('says what weather is coming, and the date', async ({ page }) => {
  await day(page, 'Regen');
  await expect(page.getByRole('list', { name: 'Weer' }).getByRole('listitem')).toHaveText(['Zware windstoten verwacht vanaf 19:00', 'Regen tot 17:00']);
  await expect(page.locator('.advice .today')).toHaveText(/^(ma|di|wo|do|vr|za|zo) \d+ [a-z]+$/);
  await day(page, 'Veel zon');
  await expect(page.getByRole('list', { name: 'Weer' })).toHaveCount(0);
});

test('starts the dishwasher only after a second tap, and stops it the same way', async ({ page }) => {
  let running = false, allowed = false, last: object | null = null;
  const started: unknown[] = [], ended: unknown[] = [], night = { at: Date.now() + 8 * 3_600_000, gain: 0.3 };
  const programs = [
    { id: 'auto', name: 'Auto', extras: ['Extra droog'], dry: true, hours: 2.5, exact: false, later: night },
    { id: 'eco', name: 'Eco', extras: ['Extra droog'], dry: true, hours: 4, exact: true, later: night },
    { id: 'snel', name: 'Snel 60°', extras: [], dry: false, hours: 1.5, exact: false, later: null }
  ];
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch(), state = await response.json() as { devices: { id: string; report: object }[] };
    const devices = state.devices.map((d) => (d.id === 'dishwasher' ? { ...d, control: { last, start: true }, report: last ? { activity: 'finished' } : running ? { activity: 'running', program: 'Eco' } : d.report } : d));
    await route.fulfill({ response, json: { ...state, devices } });
  });
  await page.route('**/api/look', (route) => route.fulfill({ json: allowed ? { obstacle: null, programs, suggested: 'auto', tonight: 'eco', machine: 'Eco' } : { obstacle: 'De deur staat nog open. Doe hem dicht.' } }));
  await page.route('**/api/start', async (route) => { started.push(route.request().postDataJSON()); running = true; await route.fulfill({ json: {} }); });
  await page.reload();
  await go(page, 'Apparaten');
  await page.locator('.list').getByRole('button', { name: /^Vaatwasser/ }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('De deur staat nog open. Doe hem dicht.');
  allowed = true;
  await page.getByRole('button', { name: 'Kijk opnieuw' }).click();
  await expect(page.getByText('Auto met Extra droog starten?')).toBeVisible();
  await expect(page.getByText('Op de vaatwasser staat nu Eco. WattF maakt er Auto van.')).toBeVisible();
  await expect(page.getByRole('button', { name: /met Eco en Extra droog, scheelt/ })).toBeVisible();
  await page.getByRole('button', { name: 'Snel 60°' }).click();
  await expect(page.getByText('Extra droog kan niet bij Snel 60°.')).toBeVisible();
  await expect(page.getByRole('button', { name: /scheelt/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Eco', exact: true }).click();
  await expect(page.getByText('Eco met Extra droog starten?')).toBeVisible();
  await page.getByRole('button', { name: 'Toch niet' }).click();
  expect(started).toEqual([]);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Eco', exact: true }).click();
  await page.getByRole('button', { name: 'Start nu' }).click();
  await expect(page.locator('.detail').getByText('Bezig met Eco')).toBeVisible();
  expect(started).toEqual([{ device: 'dishwasher', program: 'eco', at: null }]);
  await page.route('**/api/stop', async (route) => { ended.push(route.request().postDataJSON()); last = { id: '1', device: 'dishwasher', action: 'stop', washing: true, by: 'person', at: Date.now(), start: Date.now(), expires: Date.now(), status: 'confirmed' }; await route.fulfill({ json: {} }); });
  await page.getByRole('button', { name: 'Stop programma' }).click();
  await expect(page.getByText('Eco stoppen?')).toBeVisible();
  await page.getByRole('button', { name: 'Toch niet' }).click();
  expect(ended).toEqual([]);
  await page.getByRole('button', { name: 'Stop programma' }).click();
  await page.getByRole('button', { name: 'Ja, stop' }).click();
  await expect(page.locator('.list').getByText('Gestopt')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Er zit schone vaat in' })).toHaveCount(0);
  expect(ended).toEqual([{ device: 'dishwasher', washing: true }]);
});

test('shows a tip about the weather, and leaves it out when someone does not want it', async ({ page }) => {
  await day(page, 'Regen');
  await page.locator('.demobar').getByRole('slider').fill('17.5');
  await expect(page.getByRole('heading', { name: 'Doe je ramen dicht.' })).toBeVisible();
  await go(page, 'Instellingen');
  await group(page, 'Weer');
  await page.getByRole('group', { name: 'Weertips' }).getByRole('button', { name: 'Ramen dicht' }).click();
  await expect(page.getByRole('group', { name: 'Weertips' }).getByRole('button', { name: 'Ramen dicht' })).toHaveAttribute('aria-pressed', 'false');
  await go(page, 'Nu');
  await expect(page.getByRole('heading', { name: 'Doe je ramen dicht.' })).toHaveCount(0);
});

test('tells that the laundry can go outside once the washing machine is done', async ({ page }) => {
  await day(page, 'Gewone dag');
  await expect(page.getByRole('heading', { name: /buiten/ })).toHaveCount(0);
  await page.locator('.demobar').getByRole('slider').fill('9.5');
  await expect(page.getByRole('heading', { name: 'Je was kan straks naar buiten.' })).toBeVisible();
  await page.locator('.demobar').getByRole('slider').fill('11');
  await expect(page.getByRole('heading', { name: 'Je was wil naar buiten.' })).toBeVisible();
});

test('loads a newer version of the screen by itself, but not while someone is busy', async ({ page }) => {
  let version = 'oud', loads = 0;
  page.on('load', () => loads++);
  await page.clock.install();
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'x-wattf-version': version } });
  });
  const later = async (seconds: number) => { for (let i = 0; i < seconds; i += 5) { const answer = page.waitForResponse('**/api/state'); await page.clock.runFor(5100); await answer; } };
  await page.reload();
  await expect(page.getByRole('heading')).toBeVisible();
  loads = 0;
  version = 'nieuw';
  await go(page, 'Instellingen');
  await group(page, 'Stroom');
  await page.getByLabel('Energiecontract').focus();
  await later(80);
  expect(loads).toBe(0);
  await page.getByLabel('Energiecontract').blur();
  await later(5);
  await expect.poll(() => loads).toBe(1);
  // and only once
  await expect(page.getByRole('heading')).toBeVisible();
  await later(80);
  expect(loads).toBe(1);
});

test('tells that the clock changes only when there is nothing else to say, until someone taps it away', async ({ page }) => {
  let quiet = false;
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch(), state = await response.json() as { plan: object; now: number; bins: object };
    await route.fulfill({ response, json: { ...state, bins: { ...state.bins, notice: null, back: null }, clockChange: 'Vannacht verandert de tijd.', ...(quiet && { plan: { ...state.plan, tips: [], peak: null, mood: 'fine' }, sky: [], shower: null, heating: null, finish: null, agenda: [], lights: null, outside: [] }) } });
  });
  await page.reload();
  // an appointment, a tip or the lamps go first
  await expect(page.locator('.dial .time')).toBeVisible();
  await page.request.put('/api/demo', { data: { day: 'regen', hour: 15 } });
  await page.reload();
  await expect(page.getByRole('list', { name: 'Agenda' })).toBeVisible();
  await expect(page.locator('.aside')).toHaveCount(0);
  quiet = true;
  await expect(page.locator('.aside')).toContainText('Vannacht verandert de tijd.', { timeout: 10_000 });
  await expect(page.locator('.versus')).toHaveCount(2);
  await page.getByRole('button', { name: 'Goed om te weten' }).click();
  await expect(page.locator('.aside')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.dial .time')).toBeVisible();
  await expect(page.locator('.aside')).toHaveCount(0);
});

test('lights the lamps on the wall of the house as the lamps outside do', async ({ page }) => {
  const outside = page.locator('.lantern.lit'), windows = page.locator('.window.lit');
  await page.request.put('/api/demo', { data: { day: 'mist', hour: 19 } });
  await page.reload();
  await expect(outside).toHaveCount(2);
  await expect(windows).toHaveCount(3);
  await page.request.put('/api/demo', { data: { day: 'mist', hour: 12 } });
  await page.reload();
  await expect(windows).toHaveCount(2);
  await expect(outside).toHaveCount(0);
});
