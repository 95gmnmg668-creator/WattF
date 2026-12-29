import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens } from '../server/tokens.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { startBridge } from '../tests/bridge.ts';
import { daikinToken, startDaikin } from '../tests/daikin.ts';
import { market, weather } from '../tests/helpers.ts';
import { startMachine } from '../tests/machine.ts';

test.use({ deviceScaleFactor: 2 });

/** An imitated home. `price`: what power costs without the taxes, so many hours from now. */
async function atHome({ price, sun = 0, water = 46, clock = Date.now }: { price: (hours: number) => number; sun?: number; water?: number; clock?: () => number }) {
  const home = await startFakeHome(() => houseAt(12, { temperature: 7, sun })), bridge = await startBridge(), daikin = await startDaikin(), machine = await startMachine(), dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  const tokens = fileTokens(join(dir, 'tokens.json')), midnight = startOfDay(clock()), hour = Math.floor(clock() / HOUR) * HOUR;
  tokens.set('onecta', daikinToken());
  tokens.set('homeconnect', { access: 'a', refresh: 'r', expires: Date.now() + 86_400_000 });
  machine.program = 'Dishcare.Dishwasher.Program.Auto2';
  daikin.water = { target: 48, now: water, settable: true };
  bridge.lamps = [{ id: 'a', name: 'Lamp A', on: true, status: 'connected', room: 'Kamer A', archetype: 'sultan_bulb' }, { id: 'b', name: 'Lamp B', on: true, status: 'connected', room: 'Kamer B', archetype: 'sultan_bulb' }];
  const sources = {
    market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, (i) => price((from + i * HOUR - hour) / HOUR)), used: ['voorbeeld'], failed: [], checked: 0, differs: 0 }),
    weather: async () => weather(startOfDay(midnight, -1), 96)
  };
  const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources, clock, bridge: { host: bridge.host, key: 'sleutel' }, boiler: { ...daikin.options, litres: 300 }, dishwasher: { clientId: 'voorbeeld', base: machine.base, button: true } });
  running.engine.settings.update({ operateDaikin: true, dishwasherNight: true, dishwasherReady: null, tipsOff: ['nice'] });
  await running.engine.hub.poll(true);
  const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const close = async () => { server.closeAllConnections(); server.close(); await running.stop(); bridge.close(); machine.close(); await daikin.close(); await home.close(); };
  return { bridge, daikin, machine, engine: running.engine, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close };
}

/** Pages through the tips until this one is there. */
const find = async (page: Page, text: RegExp) => {
  const heading = page.locator('.advice').getByRole('heading', { level: 1 });
  await expect(async () => { if (!text.test(await heading.innerText())) await page.getByRole('button', { name: 'Volgende tip' }).click({ timeout: 1000 }); expect(await heading.innerText()).toMatch(text); }).toPass({ timeout: 20_000 });
};
const planned = (page: Page, name: string) => page.getByRole('list', { name: 'Gepland' }).getByRole('button', { name: new RegExp(`^${name}`) });
const fits = async (page: Page) => { expect((await page.locator('.advice').boundingBox())!.y).toBeGreaterThanOrEqual(0); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); };

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  const shot = async (page: Page, what: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tik-${name}-${what}.png` }); };

  test(`plans the dishwasher after one tap, on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    const { machine, engine, url, close } = await atHome({ price: (h) => (h >= 3 && h < 9 ? 0.02 : 0.3) });
    try {
      const tip = engine.state().plan.tips.find((t) => t.id === 'dishwasher')!, night = /^(23|0\d)$/.test(new Date(tip.at).toLocaleTimeString('nl-NL', { hour: '2-digit', timeZone: 'Europe/Amsterdam' })) && new Date(tip.at).getUTCHours() !== 6;
      if (night) machine.program = 'Dishcare.Dishwasher.Program.Eco50';
      machine.allowed = false;
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await find(page, /^Zet je vaatwasser .* aan\.$/);
      await shot(page, 'vaatwasser');
      const yes = page.getByRole('button', { name: 'Ja, doe maar' });
      await yes.click();
      await expect(page.getByText('Druk op de vaatwasser op Start op afstand.')).toBeVisible();
      await shot(page, 'vaatwasser-mist');
      await fits(page);
      machine.allowed = true;
      // another program on the machine may be on purpose, so then it asks once more
      const right = machine.program;
      machine.program = 'Dishcare.Dishwasher.Program.Kurz60';
      await yes.click();
      await expect(page.getByText('Op de vaatwasser staat nu Snel 60°.')).toBeVisible();
      await shot(page, 'vaatwasser-ander');
      await fits(page);
      await page.getByRole('button', { name: 'Nee', exact: true }).click();
      expect(machine.writes).toEqual([]);
      machine.program = right;
      await yes.click();
      const line = planned(page, 'Vaatwasser');
      await expect(line.or(page.getByRole('heading', { name: 'De start is onderweg.' }))).toBeVisible();
      await expect(line).toHaveText(/^Vaatwasser start .*om \d\d:\d\d$/, { timeout: 20_000 });
      await shot(page, 'vaatwasser-gepland');
      await fits(page);
      expect(machine.writes).toHaveLength(1);
      expect(JSON.stringify(machine.writes)).toContain(night ? 'Eco50' : 'Auto2');
      expect(Math.abs(Date.now() + machine.delay * 1000 - tip.at)).toBeLessThan(2 * 60_000);
      await line.click();
      await page.getByRole('button', { name: 'Zeg start af' }).click();
      await page.getByRole('button', { name: 'Ja, zeg af' }).click();
      await expect.poll(() => machine.state).toBe('Ready');
      await page.getByRole('navigation').getByRole('button', { name: 'Nu' }).click();
      await find(page, /^Zet je vaatwasser .* aan\.$/);
      expect([machine.state, machine.writes.at(-1)!.method]).toEqual(['Ready', 'DELETE']);
    } finally { await close(); }
  });

  test(`heats the water at the hour of the tip after one tap, on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    const noon = startOfDay(Date.now()) + 9 * HOUR, { daikin, engine, url, close } = await atHome({ clock: () => noon, water: 42, price: (h) => (h >= 4 && h < 6 ? 0 : 0.4) });
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await find(page, /^Laat je boiler .* opwarmen\.$/);
      await expect(page.getByText('dan begint de boiler vanzelf eerder')).toBeVisible();
      await shot(page, 'boiler');
      await fits(page);
      const at = engine.state().plan.tips.find((t) => t.id === 'boiler')!.at;
      await page.getByRole('button', { name: 'Ja, doe maar' }).click();
      await expect(planned(page, 'Boiler')).toHaveText(/^Boiler om \d\d:00 extra tot 55 °C$/);
      await expect(page.getByRole('heading', { level: 1 })).not.toContainText('boiler');
      await shot(page, 'boiler-gepland');
      expect(engine.state().boost!.current).toMatchObject({ at, state: 'planned' });
      expect(daikin.writes).toEqual([]);
      await planned(page, 'Boiler').click();
      await page.getByRole('button', { name: 'Zeg af' }).click();
      await expect.poll(() => engine.state().boost!.current).toBeNull();
      await page.getByRole('navigation').getByRole('button', { name: 'Nu' }).click();
      await find(page, /^Laat je boiler .* opwarmen\.$/);
      // without the setting it stays advice
      engine.settings.update({ operateDaikin: false });
      await expect(page.getByText('zet dan bij Instellingen Daikin bedienen aan')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByRole('button', { name: 'Ja, doe maar' })).toHaveCount(0);
    } finally { await close(); }
  });

  test(`uses the sun that is to spare, on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    const ahead = startOfDay(Date.now()) + 12 * HOUR - Date.now(), { daikin, machine, engine, url, close } = await atHome({ clock: () => Date.now() + ahead, price: (h) => (h < 1 ? -0.02 : 0.3), sun: 4 });
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await find(page, /^Zet nu alles aan\./);
      await shot(page, 'zon');
      await fits(page);
      await page.getByRole('button', { name: 'Verwarm de boiler' }).click({ timeout: 10_000 });
      await expect(planned(page, 'Boiler')).toHaveText('Boiler verwarmt nu tot 55 °C', { timeout: 20_000 });
      await shot(page, 'zon-boiler');
      await expect.poll(() => daikin.water.target, { timeout: 20_000 }).toBe(55);
      await planned(page, 'Boiler').click();
      await page.getByRole('button', { name: 'Stop', exact: true }).click();
      await page.getByRole('navigation').getByRole('button', { name: 'Nu' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('De boiler gaat terug naar 48 °C.');
      // it waits for the answer about the first command, and looks again every minute
      await engine.climate.get('boiler')!.settled;
      await engine.boost!.tick();
      expect(daikin.water.target).toBe(48);
      await find(page, /^Zet nu alles aan\./);
      await page.getByRole('button', { name: 'Start de vaatwasser' }).click();
      await expect.poll(() => machine.state, { timeout: 20_000 }).toBe('Run');
      expect(machine.writes).toHaveLength(1);
    } finally { await close(); }
  });

  test(`switches off lamps that burned for hours, on a ${name}`, async ({ page }) => {
    test.setTimeout(90_000);
    // the lamps are first seen now, and this home lives seven hours later
    const { bridge, machine, engine, url, close } = await atHome({ clock: () => Date.now() + 7 * HOUR, price: () => 0.02 });
    try {
      machine.state = 'Inactive';
      await engine.hub.poll(true);
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await expect(page.getByText('Kamer A en Kamer B hebben het licht nog aan.')).toBeVisible({ timeout: 15_000 });
      await shot(page, 'lampen');
      await fits(page);
      expect(bridge.writes).toEqual([]);
      await page.getByRole('button', { name: 'Doe uit' }).click();
      await expect(page.getByText('hebben het licht nog aan')).toHaveCount(0, { timeout: 15_000 });
      expect(bridge.lamps.map((l) => l.on)).toEqual([false, false]);
    } finally { await close(); }
  });
}
