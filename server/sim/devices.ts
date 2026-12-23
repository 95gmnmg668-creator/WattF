import { createSocket } from 'node:dgram';
import http from 'node:http';
import { createServer as createTcp, type AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';
import { parseConfig, type Config } from '../config.ts';
import { memoryTokens, type TokenStore } from '../tokens.ts';
import type { HouseState } from './house.ts';

/**
 * Imitated devices on this computer. They speak the same protocols as the real ones, so the demo
 * goes through exactly the same connections. They listen on 127.0.0.1 only.
 */
export interface FakeHome { config: Config; tokens: TokenStore; close(): Promise<void>; /** Names of devices that stop answering. */ broken: Set<string>; requests: { device: string; method: string; path: string }[] }

type Reply = { status?: number; body: unknown } | null;

export async function startFakeHome(house: () => HouseState): Promise<FakeHome> {
  const broken = new Set<string>(), requests: FakeHome['requests'] = [], closers: (() => Promise<unknown>)[] = [];
  const counters = { imported: 4200, exported: 1900, produced: 9100, at: Date.now() };

  function count(h: HouseState) {
    const hours = (Date.now() - counters.at) / 3_600_000, net = h.use - h.sun;
    counters.at = Date.now();
    counters.imported += Math.max(0, net) * hours;
    counters.exported += Math.max(0, -net) * hours;
    counters.produced += h.sun * hours;
  }

  async function web(device: string, handle: (path: string, req: http.IncomingMessage, body: string) => Reply): Promise<string> {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; }).on('end', () => {
        requests.push({ device, method: req.method ?? '', path: req.url ?? '' });
        if (broken.has(device)) { res.destroy(); return; }
        const reply = handle(req.url ?? '/', req, body);
        if (!reply) { res.writeHead(404).end(); return; }
        const text = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body);
        res.writeHead(reply.status ?? 200, { 'content-type': typeof reply.body === 'string' ? 'text/plain' : 'application/json' }).end(text);
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    closers.push(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  const p1 = await web('p1', (path) => {
    const h = house();
    count(h);
    const net = (h.use - h.sun) * 1000;
    if (path === '/api') return { body: { product_type: 'HWE-P1', product_name: 'P1 Meter', serial: 'voorbeeld', firmware_version: '5.18', api_version: 'v1' } };
    return path === '/api/v1/data' ? { body: { smr_version: 50, meter_model: 'WattF voorbeeldmeter', total_power_import_kwh: counters.imported, total_power_export_kwh: counters.exported, active_power_w: Math.round(net) } } : null;
  });

  const socket = (name: string) => web(name, (path) => (path === '/api' ? { body: { product_type: 'HWE-SKT', product_name: 'Energy Socket', api_version: 'v1' } } : path === '/api/v1/data' ? { body: { wifi_strength: 90, total_power_import_kwh: 41.2, total_power_export_kwh: 0, active_power_w: 0.4 } } : null));
  const washer = await socket('washer'), dryer = await socket('dryer'), pc = await socket('pc');

  const hueBridge = await web('hue', (path, req) => {
    if (req.headers['hue-application-key'] !== 'voorbeeld') return { status: 403, body: { errors: [{ description: 'unauthorized' }], data: [] } };
    const rooms = house().rooms;
    if (path === '/clip/v2/resource/light') {
      return { body: { errors: [], data: rooms.flatMap((r, i) => Array.from({ length: r.lamps }, (_, n) => ({ id: `licht-${i}-${n}`, owner: { rid: `lamp-${i}-${n}`, rtype: 'device' }, on: { on: r.on }, dimming: { brightness: 100 }, type: 'light' }))) } };
    }
    if (path === '/clip/v2/resource/room') {
      return { body: { errors: [], data: rooms.map((r, i) => ({ id: `kamer-${i}`, metadata: { name: r.name, archetype: 'bedroom' }, children: Array.from({ length: r.lamps }, (_, n) => ({ rid: `lamp-${i}-${n}`, rtype: 'device' })), type: 'room' })) } };
    }
    return null;
  });

  const bosch = await web('bosch', (path, req, body) => {
    if (path === '/security/oauth/device_authorization') return { body: { device_code: 'code', user_code: 'ABCD-1234', verification_uri: `${req.headers.host}/koppel`, expires_in: 300, interval: 0 } };
    if (path === '/security/oauth/token') {
      const form = new URLSearchParams(body);
      return form.get('device_code') === 'code' || form.get('refresh_token') === 'voorbeeld-nieuw' ? { body: { access_token: 'voorbeeld', refresh_token: 'voorbeeld-nieuw', expires_in: 86400 } } : { status: 400, body: { error: 'invalid_grant' } };
    }
    if (req.headers.authorization !== 'Bearer voorbeeld') return { status: 401, body: { error: { key: 'invalid_token' } } };
    if (path === '/api/homeappliances') return { body: { data: { homeappliances: [{ haId: 'VOORBEELD-1', name: 'Vaatwasser', brand: 'Bosch', type: 'Dishwasher', connected: true }] } } };
    if (path === '/api/homeappliances/VOORBEELD-1/status') {
      return { body: { data: { status: [
        { key: 'BSH.Common.Status.OperationState', value: `BSH.Common.EnumType.OperationState.${house().dishwasher}` },
        { key: 'BSH.Common.Status.DoorState', value: 'BSH.Common.EnumType.DoorState.Closed' }
      ] } } };
    }
    if (path === '/api/homeappliances/VOORBEELD-1/programs/active') return { body: { data: { key: 'Dishcare.Dishwasher.Program.Eco50', options: [{ key: 'BSH.Common.Option.RemainingProgramTime', value: 5400, unit: 'seconds' }] } } };
    return null;
  });

  // one air conditioner with the older local API and one with the newer
  const airco1 = await web('airco1', (path) => {
    const h = house();
    if (path === '/aircon/get_control_info') return { body: `ret=OK,pow=${h.airco ? 1 : 0},mode=4,adv=,stemp=21.0,shum=0` };
    if (path === '/aircon/get_sensor_info') return { body: `ret=OK,htemp=${h.inside.toFixed(1)},hhum=-,otemp=${h.outside.toFixed(1)},err=0,cmpfreq=0` };
    return null;
  });
  const littleEndian = (n: number) => { const v = Math.round(n) & 0xffff; return [v & 255, v >> 8].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(); };
  const airco2 = await web('airco2', (path, req, body) => {
    if (path !== '/dsiot/multireq' || req.method !== 'POST') return null;
    // op 2 is a read; anything else would change the device
    if ((JSON.parse(body) as { requests: { op: number }[] }).requests.some((r) => r.op !== 2)) return { status: 400, body: {} };
    const h = house(), leaf = (pn: string, pv: string, md?: object) => ({ pn, pt: 3, pv, md }), branch = (pn: string, pch: object[]) => ({ pn, pt: 1, pch });
    return { body: { responses: [
      { fr: '/dsiot/edge/adr_0100.dgc_status', rsc: 2000, pc: branch('dgc_status', [branch('e_1002', [
        branch('e_A002', [leaf('p_01', h.airco ? '01' : '00')]), branch('e_A00B', [leaf('p_01', littleEndian(h.inside).slice(0, 2)), leaf('p_02', '32')]),
        branch('e_3001', [leaf('p_01', '0100'), leaf('p_02', '32'), leaf('p_03', '26')])
      ])]) },
      { fr: '/dsiot/edge/adr_0200.dgc_status', rsc: 2000, pc: branch('dgc_status', [branch('e_1003', [branch('e_A00D', [leaf('p_01', littleEndian(h.outside * 2))]), branch('e_A005', [leaf('p_01', '000000', { st: 17 })])])]) }
    ] } };
  });

  const syncbox = await web('syncbox', (path, req) => (req.headers.authorization !== 'Bearer voorbeeld' ? { status: 401, body: {} }
    : path === '/api/v1/execution' ? { body: { mode: house().tv ? 'video' : 'powersave', syncActive: house().tv, hdmiSource: 'input1', brightness: 100 } } : null));

  const ha = await web('homeassistant', (path, req) => {
    if (req.headers.authorization !== 'Bearer voorbeeld') return { status: 401, body: {} };
    const h = house();
    const states: Record<string, { state: string; attributes: object }> = {}, add = (id: string, state: string | number, attributes: object = {}) => { states[id] = { state: String(state), attributes }; };
    add('climate.warmtepomp', 'heat', { friendly_name: 'Warmtepomp', current_temperature: h.inside, temperature: 19.5 });
    add('sensor.warmtepomp_vermogen', h.heat.toFixed(2), { friendly_name: 'Warmtepomp vermogen', unit_of_measurement: 'kW', device_class: 'power' });
    add('water_heater.boiler', 'off', { friendly_name: 'Boiler', current_temperature: h.water, temperature: 50 });
    add('media_player.apple_tv_1', h.tv ? 'playing' : 'standby', { friendly_name: 'Apple TV 1' });
    add('media_player.apple_tv_2', 'unavailable', { friendly_name: 'Apple TV 2' });
    if (path === '/api/states') return { body: Object.entries(states).map(([entity_id, s]) => ({ entity_id, ...s })) };
    const found = states[path.replace('/api/states/', '')];
    return found ? { body: found } : null;
  });

  // SolarEdge inverter: Modbus TCP, function 3 only
  const modbus = createTcp((client) => {
    client.on('error', () => client.destroy());
    client.on('data', (q) => {
      requests.push({ device: 'solar', method: `functie ${q.readUInt8(7)}`, path: String(q.readUInt16BE(8)) });
      if (broken.has('solar')) { client.destroy(); return; }
      const address = q.readUInt16BE(8), size = q.readUInt16BE(10), watts = Math.round(house().sun * 1000);
      count(house());
      if (q.readUInt8(7) !== 3) { client.write(Buffer.from([q[0]!, q[1]!, 0, 0, 0, 3, q[6]!, q[7]! | 0x80, 1])); return; }
      const values = new Map<number, number>([[40069, 103], [40070, 50], [40083, watts], [40084, 0], [40095, 0], [40107, watts > 0 ? 4 : 2]]);
      const energy = Math.round(counters.produced * 1000);
      values.set(40093, energy >>> 16).set(40094, energy & 0xffff);
      const answer = Buffer.alloc(9 + size * 2);
      q.copy(answer, 0, 0, 2);
      answer.writeUInt16BE(3 + size * 2, 4);
      answer[6] = q[6]!; answer[7] = 3; answer[8] = size * 2;
      for (let i = 0; i < size; i++) answer.writeUInt16BE((values.get(address + i) ?? 0) & 0xffff, 9 + i * 2);
      client.write(answer);
    });
  });
  await new Promise<void>((r) => modbus.listen(0, '127.0.0.1', r));
  closers.push(() => new Promise((r) => { modbus.close(r); }));

  const ps5 = createSocket('udp4');
  ps5.on('message', (message, from) => {
    requests.push({ device: 'ps5', method: message.toString().split(' ')[0] ?? '', path: '' });
    if (broken.has('ps5') || !message.toString().startsWith('SRCH')) return;
    ps5.send(`HTTP/1.1 ${house().ps5 ? '200 Ok' : '620 Server Standby'}\nhost-type:PS5\n`, from.port, from.address);
  });
  await new Promise<void>((r) => ps5.bind(0, '127.0.0.1', r));
  closers.push(() => new Promise<void>((r) => ps5.close(r)));

  /** An LG television. Only reading works: switching off in the imagined household never reaches it. */
  const television = async (device: string, on: () => boolean) => {
    const tv = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    tv.on('connection', (ws) => ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString()) as { id: string; type: string; uri?: string; payload?: Record<string, unknown> };
      requests.push({ device, method: m.type, path: m.uri ?? '' });
      const answer = (type: string, payload: object) => ws.send(JSON.stringify({ type, id: m.id, payload }));
      if (m.type === 'register') answer('registered', { 'client-key': 'voorbeeld' });
      else if (m.uri === 'ssap://com.webos.service.tvpower/power/getPowerState') answer('response', { returnValue: true, state: on() ? 'Active' : 'Active Standby' });
      else answer('error', { returnValue: false });
    }));
    await new Promise<void>((r) => tv.once('listening', r));
    closers.push(() => new Promise((r) => { tv.clients.forEach((c) => c.terminate()); tv.close(r); }));
    return tv;
  };
  const tv1 = await television('tv', () => house().tv), tv2 = await television('tv-2', () => false);

  const port = (s: { address(): unknown }) => (s.address() as AddressInfo).port;
  const fromHa = (entities: object) => ({ type: 'homeassistant', url: ha, token: 'voorbeeld', entities });
  const config = parseConfig({
    solarKwp: 5,
    devices: [
      { id: 'p1', kind: 'grid', name: 'Slimme meter', link: { type: 'homewizard', host: p1 } },
      { id: 'solar', kind: 'solar', name: 'Zonnepanelen', link: { type: 'solaredge', host: '127.0.0.1', port: port(modbus) } },
      { id: 'heatpump', kind: 'heatpump', name: 'Warmtepomp', link: fromHa({ state: 'climate.warmtepomp', power: 'sensor.warmtepomp_vermogen' }) },
      { id: 'boiler', kind: 'boiler', name: 'Boiler', link: fromHa({ state: 'water_heater.boiler' }) },
      { id: 'airco-1', kind: 'airco', name: 'Airco 1', link: { type: 'daikin', host: airco1 } },
      { id: 'airco-2', kind: 'airco', name: 'Airco 2', link: { type: 'daikin', host: airco2 } },
      { id: 'dishwasher', kind: 'dishwasher', name: 'Vaatwasser', link: { type: 'homeconnect', clientId: 'voorbeeld', base: bosch } },
      { id: 'washer', kind: 'washer', name: 'Wasmachine', link: { type: 'homewizard', host: washer } },
      { id: 'dryer', kind: 'dryer', name: 'Droger', link: { type: 'homewizard', host: dryer } },
      { id: 'lights', kind: 'lights', name: 'Verlichting', link: { type: 'hue', host: hueBridge, key: 'voorbeeld' } },
      { id: 'tv-1', kind: 'tv', name: 'Tv 1', link: { type: 'webos', host: '127.0.0.1', port: port(tv1), secure: false } },
      { id: 'tv-2', kind: 'tv', name: 'Tv 2', link: { type: 'webos', host: '127.0.0.1', port: port(tv2), secure: false } },
      { id: 'tv-3', kind: 'oldtv', name: 'Oude tv' },
      { id: 'apple-tv-1', kind: 'mediaplayer', name: 'Apple TV 1', link: fromHa({ state: 'media_player.apple_tv_1' }) },
      { id: 'apple-tv-2', kind: 'mediaplayer', name: 'Apple TV 2', link: fromHa({ state: 'media_player.apple_tv_2' }) },
      { id: 'syncbox', kind: 'syncbox', name: 'Hue Sync Box', link: { type: 'huesync', host: syncbox, token: 'voorbeeld' } },
      { id: 'ps5', kind: 'console', name: 'PlayStation 5', link: { type: 'playstation', host: '127.0.0.1', port: ps5.address().port } },
      { id: 'pc', kind: 'computer', name: 'Gamingcomputer', link: { type: 'homewizard', host: pc } },
      { id: 'laptops', kind: 'laptop', name: 'Laptops' },
      { id: 'airfryer', kind: 'airfryer', name: 'Airfryer' }
    ]
  });
  const tokens = memoryTokens({ homeconnect: { access: 'voorbeeld', refresh: 'voorbeeld-nieuw', expires: Date.now() + 365 * 86_400_000 }, 'webos:127.0.0.1': { access: 'voorbeeld', refresh: '', expires: 0 } });
  return { config, tokens, broken, requests, close: async () => { await Promise.all(closers.map((c) => c())); } };
}
