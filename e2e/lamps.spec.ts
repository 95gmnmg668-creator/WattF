import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { startBridge } from '../tests/bridge.ts';

test.use({ deviceScaleFactor: 2 });

/** WattF as it runs at home, with an imitated meter and bridge and made-up lamps. */
async function atHome(more: Record<string, string[]> = {}) {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), bridge = await startBridge();
  const house: Record<string, string[]> = {
    Keuken: ['Aanrecht', 'Kookeiland 1', 'Kookeiland 2', 'Plint'], Hal: ['Kapstok'], Logeerkamer: ['Bureau', 'Nachtkastje'], Speelkamer: ['Wolk'],
    Eetkamer: ['Dressoir', 'Eettafel 1', 'Eettafel 2'], Bijkeuken: ['Werkblad'], Atelier: ['Ezel', 'Kast', 'Raam', 'Spot'], Berging: ['Stelling'], ...more
  };
  bridge.kinds = { Tuin: 'garden' };
  const on = ['Aanrecht', 'Kookeiland 1', 'Kookeiland 2', 'Kapstok', 'Eettafel 1', 'Eettafel 2'], away = ['Nachtkastje', 'Kast'];
  bridge.lamps = Object.entries(house).flatMap(([room, names]) => names.map((name) => ({ id: name.replaceAll(' ', '-'), name, room, on: on.includes(name), status: away.includes(name) ? 'connectivity_issue' : 'connected', archetype: 'sultan_bulb' })));
  // the same lamps as a room, so not worth showing
  bridge.zones = [{ name: 'Koken', lamps: bridge.lamps.filter((l) => l.room === 'Keuken').map((l) => l.id) }];
  const meter = (home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host;
  const running = await startMeter(meter, { dir: mkdtempSync(join(tmpdir(), 'wattf-')), bridge: { host: bridge.host, key: 'sleutel' } });
  const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { bridge, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, async close() { server.closeAllConnections(); server.close(); await running.stop(); bridge.close(); await home.close(); } };
}

/** The bridge has confirmed everything that was asked. */
const settled = (page: Page) => expect(page.locator('[aria-busy=true]')).toHaveCount(0, { timeout: 10_000 });

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`switches a lamp and a room with a tap on a ${name}`, async ({ page }) => {
    const { bridge, url, close } = await atHome();
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click();
      await page.getByRole('button', { name: /^Verlichting/ }).click();
      const room = page.locator('.group .open').filter({ hasText: 'Atelier' });
      // the first answer of the devices comes with the second look at the state
      await expect(room).toContainText('4 lampen, uit, 1 niet bereikbaar', { timeout: 15_000 });
      await expect(page.locator('.lamps .group')).toHaveCount(8);
      // many rooms that are on scroll within their own line and do not push the switches off the screen
      expect(await page.getByRole('switch').evaluateAll((all) => all.every((s) => s.getBoundingClientRect().right <= innerWidth - 16))).toBe(true);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lampen-${name}.png` });
      await room.click();
      const spot = page.getByRole('switch', { name: 'Spot' });
      await spot.click();
      await expect(spot).toBeChecked();
      await settled(page);
      expect(bridge.writes).toEqual([{ path: '/clip/v2/resource/light/Spot', body: { on: { on: true } } }]);
      await expect(page.getByRole('switch', { name: 'Kast', exact: true })).toBeDisabled();
      await expect(room).toContainText('4 lampen, 1 aan');
      if (process.env.SHOTS) { await spot.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/lampen-${name}-open.png` }); }
      await page.getByRole('switch', { name: 'Alles in Atelier' }).click();
      await expect(room).toContainText('4 lampen, uit');
      await expect(spot).not.toBeChecked();
      // one lamp in a room: nothing to open, the switch is the lamp
      const single = page.getByRole('switch', { name: 'Kapstok in Hal' });
      await single.click();
      await expect(single).not.toBeChecked();
      await settled(page);
      expect(bridge.writes.at(-1)!.path).toBe('/clip/v2/resource/light/Kapstok');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lampen-${name}-alles-uit.png` });
      bridge.onSwitch = 'error';
      await page.getByRole('switch', { name: 'Alles in Logeerkamer' }).click();
      await expect(page.getByRole('alert')).toContainText('Niet gelukt');
      await expect(page.getByRole('switch', { name: 'Alles in Logeerkamer' })).not.toBeChecked();
    } finally { await close(); }
  });

  test(`answers a tap at once while the bridge is slow, on a ${name}`, async ({ page }) => {
    const { bridge, url, close } = await atHome();
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lampen-${name}-${what}.png` }); };
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click();
      await page.getByRole('button', { name: /^Verlichting/ }).click();
      const room = page.locator('.group').filter({ hasText: 'Atelier' }), all = page.getByRole('switch', { name: 'Alles in Atelier' }), moving = () => page.evaluate(() => document.getAnimations().filter((a) => a instanceof CSSAnimation).length);
      await expect(all).toBeEnabled({ timeout: 15_000 });
      bridge.slow = 700;
      await all.click();
      await expect(all).toBeChecked({ timeout: 500 });
      await expect(room).toContainText('Gaat aan');
      expect(await moving()).toBe(1);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      expect(await moving()).toBe(0);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await all.click({ force: true });
      const kitchen = page.getByRole('switch', { name: 'Alles in Keuken' });
      await kitchen.click();
      await expect(kitchen).not.toBeChecked({ timeout: 500 });
      await kitchen.click({ force: true });
      await shot('wacht');
      await settled(page);
      await expect(all).toBeChecked();
      await expect(room).toContainText('4 lampen, 3 aan');
      expect(bridge.writes.length).toBe(2);
      // two at once that both fail: both go back, both with the reason
      bridge.onSwitch = 'error';
      const one = page.getByRole('switch', { name: 'Kapstok in Hal' }), two = page.getByRole('switch', { name: 'Wolk in Speelkamer' });
      await one.click();
      await two.click();
      await expect(one).not.toBeChecked({ timeout: 500 });
      await expect(page.getByRole('alert')).toHaveCount(2, { timeout: 10_000 });
      await expect(one).toBeChecked();
      await expect(two).not.toBeChecked();
      await shot('mislukt');
    } finally { await close(); }
  });
}

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`turns everything downstairs off and on again from the first screen, on a ${name}`, async ({ page }) => {
    const { bridge, url, close } = await atHome({ Tuin: ['Schutting', 'Terras'] });
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/beneden-${name}-${what}.png` }); };
    const burning = () => bridge.lamps.filter((l) => l.on).map((l) => l.id);
    bridge.lamps.find((l) => l.id === 'Terras')!.on = bridge.lamps.find((l) => l.id === 'Ezel')!.on = true;
    const before = burning();
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      const unfold = async () => { if (name === 'phone') await page.getByRole('button', { name: 'Snel bedienen' }).click({ timeout: 15_000 }); };
      await unfold();
      // the first time someone says once where each room is
      await page.getByRole('button', { name: 'Lampen beneden, kies eerst de kamers' }).click({ timeout: 15_000 });
      await page.getByRole('button', { name: 'Kamers indelen' }).click();
      const place = (room: string, floor: string) => page.getByRole('group', { name: room, exact: true }).getByRole('button', { name: floor });
      // the Hue app already told this one
      await expect(place('Tuin', 'Buiten')).toHaveAttribute('aria-pressed', 'true');
      for (const [floor, rooms] of Object.entries({ Beneden: ['Keuken', 'Hal', 'Eetkamer', 'Bijkeuken'], Boven: ['Logeerkamer', 'Speelkamer', 'Berging'], Zolder: ['Atelier'] })) for (const room of rooms) await place(room, floor).click();
      await expect(place('Atelier', 'Zolder')).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await shot('kiezen');
      await page.getByRole('button', { name: 'Terug naar Verlichting' }).click();
      const floors = page.locator('.lamps .floor');
      await expect(floors).toHaveText([/Beneden6 van 9 lampen aan/, /Boven4 lampen, uit, 1 niet bereikbaar/, /Zolder1 van 4 lampen aan, 1 niet bereikbaar/, /Buiten1 van 2 lampen aan/]);
      await expect(page.locator('.lamps .group')).toHaveCount(4);
      await shot('lampen');
      // a tap on the name opens only the rooms of that floor
      await floors.filter({ hasText: 'Beneden' }).locator('.open').click();
      await expect(page.locator('.lamps .group .open > span:first-child')).toHaveText(['Keuken', 'Hal', 'Eetkamer', 'Bijkeuken']);
      // the name has the colour that belongs to the card
      expect(await page.locator('.card').filter({ hasText: 'Eetkamer' }).evaluate((e) => getComputedStyle(e.querySelector('span')!).color === getComputedStyle(e).color)).toBe(true);
      await shot('open');
      await page.getByRole('button', { name: 'Terug naar de verdiepingen' }).click();
      const garden = page.getByRole('switch', { name: 'Alles buiten' });
      await garden.click();
      await settled(page);
      await expect(garden).not.toBeChecked();
      expect(burning()).toEqual(before.filter((l) => l !== 'Terras'));
      await garden.click();
      await settled(page);
      await expect(garden).toBeChecked();
      await page.getByRole('navigation').getByRole('button', { name: 'Nu', exact: true }).click();
      await unfold();
      const widget = page.getByRole('switch', { name: 'Lampen beneden' });
      await expect(widget).toBeChecked();
      await shot('aan');
      await widget.click();
      await expect(widget).not.toBeChecked({ timeout: 500 });
      await settled(page);
      await expect(widget).not.toBeChecked();
      expect(burning()).toEqual(['Ezel', 'Terras']);
      await shot('uit');
      await widget.click();
      await settled(page);
      await expect(widget).toBeChecked();
      expect(burning()).toEqual(before);
      bridge.onSwitch = 'error';
      await widget.click();
      await expect(page.locator('.shortcuts [role=status]')).toContainText('Niet gelukt', { timeout: 10_000 });
      await expect(widget).toBeChecked();
    } finally { await close(); }
  });
}

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`changes brightness, white and colour of a room and a lamp on a ${name}`, async ({ page }) => {
    const { bridge, url, close } = await atHome();
    const shot = async (what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/licht-${name}-${what}.png` }); };
    bridge.looks = { Aanrecht: { mirek: 366, xy: { x: 0.45, y: 0.41 } }, 'Kookeiland-1': { mirek: 366, xy: { x: 0.45, y: 0.41 } }, 'Kookeiland-2': { mirek: 366 }, Kapstok: { mirek: 300 }, 'Eettafel-1': { mirek: null, xy: { x: 0.25, y: 0.12 }, along: [{ x: 0.25, y: 0.33 }, { x: 0.25, y: 0.12 }, { x: 0.38, y: 0.17 }] }, 'Eettafel-2': { mirek: null, xy: { x: 0.55, y: 0.33 }, brightness: 45 } };
    const targets = ['Aanrecht', 'Kookeiland-1', 'Kookeiland-2'];
    bridge.scenes = [
      { id: 'a', name: 'Avondgloed', group: 'k-Keuken', targets, colors: [{ x: 0.6, y: 0.36 }, { x: 0.5, y: 0.4 }, { x: 0.35, y: 0.2 }] }, { id: 'b', name: 'Bosrand', group: 'k-Keuken', targets, colors: [{ x: 0.25, y: 0.6 }, { x: 0.4, y: 0.5 }] },
      { id: 'c', name: 'Lezen', group: 'k-Keuken', targets, now: 'static' }, { id: 'd', name: 'Dagritme', group: 'k-Keuken', targets: ['c'], daily: true }, { id: 'e', name: 'Zeelicht', group: 'k-Keuken', targets, colors: [{ x: 0.17, y: 0.2 }, { x: 0.2, y: 0.35 }] }
    ];
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click();
      await page.getByRole('button', { name: /^Verlichting/ }).click();
      await expect(page.locator('.group .card').first()).toBeVisible({ timeout: 15_000 });
      // a strip with three colours and a lamp with another: the card shows all four
      expect((await page.locator('.card').filter({ hasText: 'Eetkamer' }).evaluate((e) => getComputedStyle(e).getPropertyValue('--light'))).match(/#/g)).toHaveLength(4);
      await shot('kamers');
      await page.locator('.group .open').filter({ hasText: 'Keuken' }).first().click({ timeout: 15_000 });
      const dim = page.getByRole('slider', { name: 'Helderheid van Keuken' });
      await expect(dim).toHaveValue('80');
      await shot('kamer');
      const middle = async (of: Locator, x = 0.5, y = 0.5) => { await of.scrollIntoViewIfNeeded(); const b = (await of.boundingBox())!; await page.mouse.click(b.x + b.width * x, b.y + b.height * y); };
      await middle(dim, 0.4);
      await settled(page);
      expect(bridge.writes.map((w) => w.path.split('/').at(-1))).toEqual(['Aanrecht', 'Kookeiland-1', 'Kookeiland-2']);
      expect(Math.abs(bridge.looks.Aanrecht!.brightness! - 40)).toBeLessThan(4);
      // a theme first stands still, its colours move only when someone asks for it
      const themes = page.getByRole('group', { name: 'Thema’s van Keuken' });
      await expect(themes.getByRole('button', { name: 'Lezen' })).toHaveAttribute('aria-pressed', 'true');
      await themes.getByRole('button', { name: 'Avondgloed' }).click();
      const moves = themes.getByRole('switch', { name: 'Avondgloed laten bewegen' });
      await expect(moves).not.toBeChecked({ timeout: 10_000 });
      await moves.click();
      await settled(page);
      await expect(moves).toBeChecked();
      expect(bridge.writes.splice(3).map((w) => w.body)).toEqual([{ recall: { action: 'active' } }, { recall: { action: 'dynamic_palette' } }]);
      // one lamp by itself: first in colour on the wheel, then warm white
      await page.locator('li .open').filter({ hasText: 'Aanrecht' }).click();
      const lamp = page.getByRole('group', { name: 'Licht van Aanrecht' });
      await lamp.getByRole('button', { name: 'Kleur' }).click();
      await middle(lamp.getByRole('slider', { name: 'Kleur' }), 0.06);
      await expect(lamp.getByRole('slider', { name: 'Kleur' })).toHaveAttribute('aria-valuetext', /Paars|Roze/, { timeout: 500 });
      await settled(page);
      expect(bridge.writes.length).toBe(4);
      expect(bridge.writes[3]).toMatchObject({ path: '/clip/v2/resource/light/Aanrecht', body: { color: { xy: { x: expect.any(Number) } } } });
      await page.locator('.about').evaluate((e) => e.scrollIntoView({ block: 'start' }));
      await shot('lamp');
      await lamp.getByRole('button', { name: 'Wit' }).click();
      await middle(lamp.getByRole('slider', { name: 'Wit' }), 0.5, 0.1);
      await settled(page);
      expect(bridge.looks.Aanrecht!.mirek).toBeGreaterThan(440);
      await expect(lamp.getByRole('slider', { name: 'Wit' })).toHaveAttribute('aria-valuetext', 'Warm wit');
      // a lamp that can only dim shows only that
      await page.locator('li .open').filter({ hasText: 'Plint' }).click();
      await expect(page.getByRole('slider', { name: 'Helderheid van Plint' })).toBeVisible();
      await expect(page.getByRole('group', { name: 'Licht van Plint' })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    } finally { await close(); }
  });
}
