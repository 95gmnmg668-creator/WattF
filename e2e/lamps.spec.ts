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
      // switching off above the list moves nothing, and a wrong tap can be undone in the same place
      const place = async (of: Locator) => { const b = await of.boundingBox(); return [Math.round(b!.x), Math.round(b!.y)]; };
      const list = page.getByRole('switch', { name: 'Alles in Keuken' }), next = page.getByRole('button', { name: 'Zet Eetkamer uit' });
      await expect(page.locator('.lit button')).toHaveCount(2);
      const before = [await place(list), await place(next)];
      await page.getByRole('button', { name: 'Zet Keuken uit' }).click();
      await expect(list).not.toBeChecked();
      await expect(page.getByRole('button', { name: 'Zet Keuken aan' })).toBeEnabled();
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lampen-${name}-uitgezet.png` });
      expect([await place(list), await place(next)]).toEqual(before);
      await next.click();
      await expect(page.getByText('Alles is uit')).toBeVisible({ timeout: 10_000 });
      expect(await place(list)).toEqual(before[0]);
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
      await page.getByRole('button', { name: 'Zet Keuken uit' }).click();
      const pill = page.getByRole('button', { name: 'Keuken gaat uit', exact: true });
      await expect(pill).toHaveAttribute('data-on', 'false');
      await expect(page.getByRole('switch', { name: 'Alles in Keuken' })).not.toBeChecked({ timeout: 500 });
      await pill.click({ force: true });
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
      // the first time someone says once which rooms are downstairs
      await page.getByRole('button', { name: 'Lampen beneden, kies eerst de kamers' }).click({ timeout: 15_000 });
      await page.getByRole('button', { name: 'Kies wat beneden is' }).click();
      await expect(page.getByRole('checkbox', { name: 'Tuin' })).toHaveCount(0);
      for (const room of ['Keuken', 'Hal', 'Eetkamer', 'Bijkeuken']) await page.getByRole('checkbox', { name: room, exact: true }).check();
      await shot('kiezen');
      await page.getByRole('button', { name: 'Bewaar' }).click();
      await expect(page.getByRole('button', { name: 'Zet beneden uit' })).toBeEnabled();
      await shot('lampen');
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
