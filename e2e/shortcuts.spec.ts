import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens } from '../server/tokens.ts';
import { startBridge } from '../tests/bridge.ts';
import { daikinToken, startDaikin } from '../tests/daikin.ts';
import { startMachine } from '../tests/machine.ts';
import { group } from './group.ts';

test.use({ deviceScaleFactor: 2 });

/** An imitated home with lamps, a dishwasher and two air conditioners, all of them linked. */
async function atHome() {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), bridge = await startBridge(), daikin = await startDaikin(), machine = await startMachine(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  bridge.lamps.push({ id: 'd', name: 'Lamp D', on: true, status: 'connected', room: 'Keuken', archetype: 'sultan_bulb' });
  bridge.zones = [{ name: 'Beneden', kind: 'downstairs', lamps: ['a', 'b', 'd'] }];
  const tokens = fileTokens(join(dir, 'tokens.json'));
  tokens.set('onecta', daikinToken());
  tokens.set('homeconnect', { access: 'a', refresh: 'r', expires: Date.now() + 86_400_000 });
  const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, {
    dir, bridge: { host: bridge.host, key: 'sleutel' }, boiler: daikin.options, aircos: [{ gateway: 'ab-12', name: 'Woonkamer' }, { gateway: 'cd-34', name: 'Zolder' }], dishwasher: { clientId: 'voorbeeld', base: machine.base, button: true }
  });
  const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const close = async () => {
  server.closeAllConnections();
  server.close();
  await running.stop();
  bridge.close();
  machine.close();
  await daikin.close();
  await home.close();
  };
  return { bridge, daikin, machine, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close };
}

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`operates the lamps, the dishwasher and the air conditioner with round buttons on a ${name}`, async ({ page }) => {
    test.setTimeout(120_000);
    const { daikin, machine, url, close } = await atHome();
    const go = (to: string) => page.getByRole('navigation').getByRole('button', { name: to, exact: true }).click(), row = page.getByRole('group', { name: 'Snel bedienen' }), said = page.locator('.shortcuts').getByRole('status');
    // on a phone the circles wait behind three dots
    const unfold = async () => { if (name === 'phone') await page.getByRole('button', { name: 'Snel bedienen' }).click({ timeout: 15_000 }); };
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rondjes-${name}-${what}.png` }); };
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      if (name === 'phone') { await expect(page.getByRole('button', { name: 'Snel bedienen' })).toBeVisible({ timeout: 15_000 }); await expect(row).toHaveCount(0); await shot('dicht'); }
      await unfold();
      await expect(row.getByRole('switch', { name: 'Lampen beneden' })).toBeChecked({ timeout: 15_000 });
      // the ring shows how many of them burn: two of the three
      const lamps = row.getByRole('switch', { name: 'Lampen beneden, 2 van 3 aan' }), part = (of: Locator) => of.locator('.part').evaluate((e) => Math.round(parseFloat((e as SVGElement).style.strokeDasharray)));
      expect(await part(lamps)).toBe(67);
      // without the setting for the Daikin there is nothing to operate
      await expect(row.getByRole('button').or(row.getByRole('switch'))).toHaveCount(2);
      await go('Instellingen');
      await group(page, 'Airco');
      await page.getByRole('group', { name: 'Daikin bedienen' }).getByRole('button', { name: 'Aan' }).click();
      await go('Instellingen');
      await group(page, 'Scherm');
      const choice = page.getByRole('group', { name: 'Knoppen op Nu' });
      const when = (airco: string, pick: string) => choice.getByRole('group', { name: airco }).getByRole('button', { name: pick });
      await expect(when('Airco Woonkamer', 'Altijd')).toHaveAttribute('aria-pressed', 'true');
      await expect(when('Airco Zolder', 'Zomer')).toHaveAttribute('aria-pressed', 'true');
      await choice.scrollIntoViewIfNeeded();
      await shot('instellingen');
      await go('Instellingen');
      await group(page, 'Airco');
      const season = page.getByRole('group', { name: 'Airco aanzetten' });
      await season.getByRole('button', { name: 'Koelen' }).click();
      await go('Nu');
      await unfold();

      const airco = row.getByRole('switch', { name: 'Airco Woonkamer' });
      await expect(airco).not.toBeChecked();
      await airco.click();
      await expect(airco).toBeChecked({ timeout: 500 });
      await expect(airco).toHaveAttribute('aria-busy', 'true');
      await expect(airco).toHaveAttribute('aria-busy', 'false', { timeout: 25_000 });
      await expect(airco).toContainText('koel');
      expect(await part(airco)).toBe(100);
      // only the ring tells that it is on, the circle stays as see-through as that of the dishwasher, which is off
      const fill = (of: Locator) => of.evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(await fill(airco)).toBe(await fill(row.getByRole('button', { name: 'Vaatwasser', exact: true })));
      expect(daikin.writes.map((w) => w.body)).toEqual([{ value: 'cooling' }, { value: 'on' }]);
      // a day that does not follow the season: a long press swaps, and the airco stays on
      const swap = row.getByRole('group', { name: 'Stand van Airco Woonkamer' });
      await airco.hover();
      await page.mouse.down();
      await page.waitForTimeout(700);
      await page.mouse.up();
      await expect(swap.getByRole('button', { name: 'Koelen' })).toHaveAttribute('aria-pressed', 'true');
      expect(daikin.writes).toHaveLength(2);
      await shot('meer-airco');
      await swap.getByRole('button', { name: 'Verwarmen' }).click();
      await expect(airco).toContainText('warm', { timeout: 500 });
      await expect(airco).toHaveAttribute('aria-busy', 'false', { timeout: 25_000 });
      await expect(airco).toContainText('warm');
      expect(daikin.writes.slice(2).map((w) => w.body)).toEqual([{ value: 'heating' }]);

      // the first tap only asks, and says what is missing
      machine.allowed = false;
      const dishwasher = row.getByRole('button', { name: /vaatwasser/i });
      await dishwasher.click();
      await expect(said).toContainText('Druk op de vaatwasser op Start op afstand.');
      await shot('mist');
      machine.allowed = true;
      await dishwasher.click();
      await expect(said).toContainText('Tik nog eens voor Auto met Extra droog.');
      await shot('vraag');
      expect(machine.writes).toEqual([]);
      // whoever does nothing starts nothing
      await expect(said).toBeEmpty({ timeout: 12_000 });
      await dishwasher.click();
      await expect(said).toContainText('Tik nog eens');
      expect(machine.writes).toEqual([]);
      await page.waitForTimeout(600);
      await dishwasher.click();
      await expect(row.getByRole('button', { name: 'Vaatwasser loopt, open' })).toBeVisible({ timeout: 20_000 });
      expect(machine.writes.length).toBe(1);
      expect(JSON.stringify(machine.writes)).toContain('Program.Auto2');
      expect(JSON.stringify(machine.writes)).toContain('ExtraDry');
      // it has only just begun, and WattF saw that itself
      expect(await part(row.getByRole('button', { name: 'Vaatwasser loopt, open' }))).toBe(100);
      await shot('loopt');
      expect(await row.locator('button').evaluateAll((all) => all.every((b) => { const r = b.getBoundingClientRect(); return r.width >= 48 && r.height >= 48 && r.right <= innerWidth && r.bottom <= innerHeight; }))).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

      await go('Instellingen');
      await group(page, 'Scherm');
      await when('Airco Zolder', 'Altijd').click();
      await go('Nu');
      await unfold();
      await expect(row.locator('button')).toHaveCount(4);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(row.getByRole('switch', { name: 'Airco Woonkamer' })).toContainText('onder');
      // the maker says that this one has no connection, so it is neither on nor off
      await expect(row.getByRole('button', { name: 'Airco Zolder, niet bereikbaar' })).toContainText('offline');
      // below the drawing, so nothing stands in front of the house
      if (name === 'phone') expect(await page.evaluate(() => document.querySelector('.circles button')!.getBoundingClientRect().top - document.querySelector('.dial')!.getBoundingClientRect().bottom)).toBeGreaterThan(40);
      await shot('vier');
      await go('Instellingen');
      await group(page, 'Scherm');
      await choice.getByRole('switch', { name: 'Vaatwasser' }).click();
      await when('Airco Woonkamer', 'Uit').click();
      await when('Airco Zolder', 'Altijd').click();
      await go('Nu');
      await unfold();
      await expect(row.getByRole('button', { name: 'Airco Zolder' })).toBeVisible();
      await expect(row.getByRole('switch', { name: 'Airco Woonkamer' })).toHaveCount(0);
      await expect(row.getByRole('button', { name: /vaatwasser/i })).toHaveCount(0);
    } finally { await close(); }
  });

  test(`shows more after a long press, on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    const { bridge, machine, url, close } = await atHome();
    bridge.lamps.push(...['Slaapkamer', 'Badkamer', 'Overloop', 'Tuin'].map((room, i) => ({ id: `x${i}`, name: `Lamp ${room}`, on: i === 0, status: 'connected', room, archetype: 'sultan_bulb' })), { id: 'x9', name: 'Nachtlamp', on: false, status: 'connected', room: 'Slaapkamer', archetype: 'sultan_bulb' });
    bridge.zones.push({ name: 'Boven', lamps: ['x0', 'x1', 'x2', 'x9'] });
    const row = page.getByRole('group', { name: 'Snel bedienen' }), said = page.locator('.shortcuts').getByRole('status'), more = row.getByRole('group', { name: 'Lampen per verdieping' }), programs = row.getByRole('group', { name: 'Programma’s' });
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/rondjes-${name}-${what}.png` }); };
    const long = async (on: Locator) => { await on.hover(); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); };
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      if (name === 'phone') await page.getByRole('button', { name: 'Snel bedienen' }).click({ timeout: 15_000 });
      const lamps = row.getByRole('switch', { name: 'Lampen beneden' }), dishwasher = row.getByRole('button', { name: 'Vaatwasser', exact: true });
      await expect(lamps).toBeChecked({ timeout: 15_000 });
      await long(lamps);
      // the long press itself switches nothing
      const above = more.getByRole('switch', { name: 'Boven' });
      await expect(above).toBeChecked();
      expect(bridge.writes).toEqual([]);
      await expect(more.getByRole('switch', { name: 'Beneden' })).toBeChecked();
      // the zone with that name in the Hue app does not stand there a second time
      await expect(more.getByRole('switch', { name: 'Boven' })).toHaveCount(1);
      // the ring counts the whole house without the garden: two of three below and one of four above
      const part = () => lamps.locator('.part').evaluate((e) => Math.round(parseFloat((e as SVGElement).style.strokeDasharray)));
      await expect(row.getByRole('switch', { name: 'Lampen beneden, 2 van 3 aan, boven 1 van 4 aan' })).toBeVisible();
      expect(await part()).toBe(43);
      await shot('meer-lampen');
      // the floors stand right below each other, without gaps to scroll through
      expect(await more.evaluate((e) => [...e.children].every((row, i, all) => !i || row.getBoundingClientRect().top - all[i - 1]!.lastElementChild!.getBoundingClientRect().bottom < 24))).toBe(true);
      expect(await more.locator('button').evaluateAll((all) => all.every((b) => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.left >= 0 && r.right <= innerWidth; }))).toBe(true);
      await above.click();
      await expect(above).not.toBeChecked({ timeout: 500 });
      await expect(above).toHaveAttribute('aria-busy', 'false', { timeout: 10_000 });
      // only the lamp that burned, so that exactly that one can come back
      expect(bridge.writes).toEqual([{ path: '/clip/v2/resource/light/x0', body: { on: { on: false } } }]);
      await expect(lamps).toBeChecked();
      expect(await part()).toBe(29);
      await page.keyboard.press('Escape');
      await expect(more).toHaveCount(0);

      // another program takes two taps too
      await long(dishwasher);
      await expect(programs).toBeVisible({ timeout: 10_000 });
      await programs.getByRole('button', { name: 'Eco' }).click();
      await expect(said).toContainText('Tik nog eens op Eco');
      await shot('meer-programmas');
      await page.waitForTimeout(600);
      expect(machine.writes).toEqual([]);
      await programs.getByRole('button', { name: 'Start Eco' }).click();
      await expect(row.getByRole('button', { name: 'Vaatwasser loopt, open' })).toBeVisible({ timeout: 20_000 });
      expect(machine.writes.length).toBe(1);
      expect(JSON.stringify(machine.writes)).toContain('Program.Eco50');
      await expect(programs).toHaveCount(0);
    } finally { await close(); }
  });
}

test('the ring of the dishwasher runs out, and the lamps have a ring before someone places the rooms', async ({ page }) => {
  test.setTimeout(60_000);
  const { bridge, machine, url, close } = await atHome();
  // nothing tells which rooms are downstairs
  bridge.zones = [];
  Object.assign(machine, { state: 'Run', progress: 40, seconds: 5400 });
  const row = page.getByRole('group', { name: 'Snel bedienen' }), dashes = (name: string) => row.getByRole('button', { name }).locator('.part').evaluate((e) => { const { strokeDasharray, strokeDashoffset } = (e as SVGElement).style; return [parseFloat(strokeDasharray), parseFloat(strokeDashoffset)].map(Math.round); });
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(url);
    await expect(row.getByRole('button', { name: 'Vaatwasser loopt, open' })).toContainText('1u30', { timeout: 15_000 });
    // 60 percent is left, and ends at the top
    expect(await dashes('Vaatwasser loopt, open')).toEqual([60, -40]);
    await expect(row.getByRole('button', { name: 'Lampen beneden, kies eerst de kamers' })).toBeVisible();
    expect(await dashes('Lampen beneden, kies eerst de kamers')).toEqual([67, 0]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ringen.png` });
  } finally { await close(); }
});
