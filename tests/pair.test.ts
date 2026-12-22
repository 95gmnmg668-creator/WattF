import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parseConfig } from '../server/config.ts';
import { pairHomeConnect, pairHue, pairTv } from '../server/pair.ts';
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
