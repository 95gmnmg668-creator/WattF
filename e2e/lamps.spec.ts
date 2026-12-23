import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { startBridge } from '../tests/bridge.ts';

test.use({ deviceScaleFactor: 2 });

/** WattF as it runs at home, with an imitated meter and bridge and made-up lamps. */
async function atHome() {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), bridge = await startBridge();
  const house: Record<string, string[]> = {
    Badkamer: ['Spiegel', 'Plafond badkamer'], Eetkamer: ['Eettafel 1', 'Eettafel 2', 'Eettafel 3', 'Dressoir'], Gang: ['Gang 1', 'Gang 2', 'Trap'], Keuken: ['Aanrecht 1', 'Aanrecht 2', 'Kookeiland 1', 'Kookeiland 2', 'Kast'],
    Overloop: ['Overloop 1', 'Overloop 2'], Slaapkamer: ['Bed links', 'Bed rechts', 'Kledingkast', 'Plafond slaapkamer'], Tuin: ['Schutting 1', 'Schutting 2', 'Schutting 3', 'Terras'], Werkkamer: ['Bureau', 'Boekenkast'],
    Woonkamer: ['Bank links', 'Bank rechts', 'Leeslamp', 'Vensterbank 1', 'Vensterbank 2', 'Tv links', 'Tv rechts']
  };
  const on = ['Eettafel 1', 'Eettafel 2', 'Eettafel 3', 'Aanrecht 1', 'Aanrecht 2', 'Bank links', 'Vensterbank 1', 'Vensterbank 2', 'Tv links', 'Tv rechts', 'Gang 1'];
  bridge.lamps = Object.entries(house).flatMap(([room, names]) => names.map((name) => ({ id: name.replaceAll(' ', '-'), name, room, on: on.includes(name), status: name === 'Bank rechts' ? 'connectivity_issue' : 'connected', archetype: 'sultan_bulb' })));
  const zone = (name: string, ...rooms: string[]) => ({ name, lamps: bridge.lamps.filter((l) => rooms.includes(l.room)).map((l) => l.id) });
  bridge.zones = [zone('Beneden', 'Eetkamer', 'Gang', 'Keuken', 'Woonkamer'), zone('Boven', 'Badkamer', 'Overloop', 'Slaapkamer', 'Werkkamer'), zone('Buiten', 'Tuin'), { name: 'Televisie kijken', lamps: ['Tv-links', 'Tv-rechts', 'Leeslamp', 'Bank-rechts'] }];
  const meter = (home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host;
  const running = await startMeter(meter, { dir: mkdtempSync(join(tmpdir(), 'wattf-')), bridge: { host: bridge.host, key: 'sleutel' } });
  const server = createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { bridge, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, async close() { server.closeAllConnections(); server.close(); await running.stop(); bridge.close(); await home.close(); } };
}

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`switches a lamp and a zone with a tap on a ${name}`, async ({ page }) => {
    const { bridge, url, close } = await atHome();
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click();
      await page.getByRole('button', { name: /^Verlichting/ }).click();
      const zone = page.getByRole('button', { name: /^Televisie kijken/ });
      // the first answer of the devices comes with the second look at the state
      await expect(zone).toContainText('2 van 4 aan', { timeout: 15_000 });
      await zone.click();
      const reading = page.getByRole('switch', { name: 'Leeslamp' });
      await reading.click();
      await expect(reading).toBeChecked();
      expect(bridge.writes).toEqual([{ path: '/clip/v2/resource/light/Leeslamp', body: { on: { on: true } } }]);
      await expect(page.getByRole('switch', { name: 'Bank rechts' })).toBeDisabled();
      await expect(zone).toContainText('3 van 4 aan');
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lampen-${name}.png` });
      await page.getByRole('switch', { name: 'Alles in Televisie kijken' }).click();
      await expect(zone).toContainText('Uit');
      await expect(reading).not.toBeChecked();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      bridge.onSwitch = 'error';
      await page.getByRole('switch', { name: 'Alles in Buiten' }).click();
      await expect(page.getByRole('alert')).toContainText('Niet gelukt');
      await expect(page.getByRole('switch', { name: 'Alles in Buiten' })).not.toBeChecked();
    } finally { await close(); }
  });
}
