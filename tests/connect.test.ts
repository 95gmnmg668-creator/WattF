import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { loadConfig, parseConfig } from '../server/config.ts';
import { connectDevice, pairHomeConnect, pairHue, pairTv, saveDevice } from '../server/connect.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { memoryTokens } from '../server/tokens.ts';

it('waits for the button on the Hue bridge', async () => {
  let asked = 0;
  const bridge = http.createServer((_req, res) => res.end(JSON.stringify(++asked < 3 ? [{ error: { type: 101, address: '', description: 'link button not pressed' } }] : [{ success: { username: 'sleutel' } }])));
  await new Promise<void>((r) => bridge.listen(0, '127.0.0.1', r));
  expect(await pairHue(`http://127.0.0.1:${(bridge.address() as AddressInfo).port}`, 5, 1)).toBe('sleutel');
  bridge.close();
});

it('links the dishwasher and the television', async () => {
  const home = await startFakeHome(() => houseAt(12, { temperature: 7, sun: 0 })), tokens = memoryTokens();
  const link = (id: string) => home.config.devices.find((d) => d.id === id)!.link!;
  const bosch = link('dishwasher'), tv = link('tv-1');
  if (bosch.type !== 'homeconnect' || tv.type !== 'webos') throw new Error('unexpected fixture');
  await pairHomeConnect('voorbeeld', tokens, bosch.base);
  await pairTv({ host: tv.host, port: tv.port, secure: false }, tokens);
  expect(tokens.get('homeconnect')!.access).toBe('voorbeeld');
  expect(tokens.get('webos:127.0.0.1')!.access).toBe('voorbeeld');
  await home.close();
});

it('ships an example configuration that is valid', () => {
  expect(parseConfig(JSON.parse(readFileSync('config.example.json', 'utf8'))).devices.length).toBeGreaterThan(10);
});

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-'));
const answers = (...list: string[]) => async () => list.shift() ?? '';

it('connects a device by asking, reading and saving it', async () => {
  const home = await startFakeHome(() => houseAt(12, { temperature: 7, sun: 0 })), dir = folder();
  const link = (id: string) => home.config.devices.find((d) => d.id === id)!.link!;
  const p1 = link('p1'), airco = link('airco-1'), second = link('airco-2'), pump = link('heatpump');
  if (p1.type !== 'homewizard' || airco.type !== 'daikin' || second.type !== 'daikin' || pump.type !== 'homeassistant') throw new Error('unexpected fixture');
  expect((await connectDevice('meter', answers(p1.host), dir)).report.power!.quality).toBe('measured');
  await connectDevice('meter', answers(p1.host), dir);
  await connectDevice('airco', answers(airco.host), dir);
  expect((await connectDevice('airco', answers(second.host), dir)).name).toBe('Airco 2');
  expect((await connectDevice('warmtepomp', answers(pump.url, 'voorbeeld', '1', '1'), dir)).report).toMatchObject({ temperature: 19.5, target: 19.5, power: { quality: 'reported' } });
  expect((await connectDevice('boiler', answers(pump.url, 'voorbeeld', '1', ''), dir)).report.power).toBeUndefined();
  expect(loadConfig(dir)!.devices.map((d) => d.id)).toEqual(['grid', 'airco', 'airco-2', 'heatpump', 'boiler']);
  await home.close();
});

it('saves nothing when a device cannot be read', async () => {
  const dir = folder();
  await expect(connectDevice('airco', answers('http://127.0.0.1:1'), dir)).rejects.toThrow();
  await expect(connectDevice('koelkast', answers(), dir)).rejects.toThrow(/kies uit/);
  expect(existsSync(join(dir, 'config.json'))).toBe(false);
});

it('keeps your own names when a device is connected again', () => {
  const dir = folder(), link = { type: 'daikin' as const, host: 'a' };
  saveDevice(dir, { kind: 'airco', name: 'Airco', link });
  saveDevice(dir, { kind: 'airco', name: 'Anders', link });
  expect(loadConfig(dir)!.devices).toMatchObject([{ id: 'airco', name: 'Airco' }]);
});
