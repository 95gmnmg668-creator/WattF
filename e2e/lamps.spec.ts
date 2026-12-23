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
    Keuken: ['Aanrecht', 'Kookeiland 1', 'Kookeiland 2', 'Plint'], Hal: ['Kapstok'], Logeerkamer: ['Bureau', 'Nachtkastje'], Speelkamer: ['Wolk'],
    Eetkamer: ['Dressoir', 'Eettafel 1', 'Eettafel 2'], Bijkeuken: ['Werkblad'], Atelier: ['Ezel', 'Kast', 'Raam', 'Spot'], Berging: ['Stelling']
  };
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

for (const [name, width, height] of [['wall', 1280, 800], ['phone', 390, 844]] as const) {
  test(`switches a lamp and a room with a tap on a ${name}`, async ({ page }) => {
    const { bridge, url, close } = await atHome();
    try {
      await page.setViewportSize({ width, height });
      await page.goto(url);
      await page.getByRole('navigation').getByRole('button', { name: 'Apparaten' }).click();
      await page.getByRole('button', { name: /^Verlichting/ }).click();
      const room = page.getByRole('button', { name: /^Atelier/ });
      // the first answer of the devices comes with the second look at the state
      await expect(room).toContainText('4 lampen, uit, 1 niet bereikbaar', { timeout: 15_000 });
      await expect(page.locator('.lamps .group')).toHaveCount(8);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/lampen-${name}.png` });
      await room.click();
      const spot = page.getByRole('switch', { name: 'Spot' });
      await spot.click();
      await expect(spot).toBeChecked();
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
      expect(bridge.writes.at(-1)!.path).toBe('/clip/v2/resource/light/Kapstok');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      bridge.onSwitch = 'error';
      await page.getByRole('switch', { name: 'Alles in Logeerkamer' }).click();
      await expect(page.getByRole('alert')).toContainText('Niet gelukt');
      await expect(page.getByRole('switch', { name: 'Alles in Logeerkamer' })).not.toBeChecked();
    } finally { await close(); }
  });
}
