import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isHome, localRequest } from '../server/adapters/http.ts';
import { createAdapter } from '../server/adapters/index.ts';
import { parseConfig, type Link } from '../server/config.ts';
import { History } from '../server/history.ts';
import { Hub, pause } from '../server/hub.ts';
import { problemIn } from '../server/problem.ts';
import { fileTokens, memoryTokens } from '../server/tokens.ts';

const servers: Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) { if (s instanceof http.Server) s.closeAllConnections(); s.close(); } });
const listen = async (s: Server) => { servers.push(s); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r)); return (s.address() as AddressInfo).port; };
const web = async (handle: http.RequestListener) => `http://127.0.0.1:${await listen(http.createServer(handle))}`;
const failure = (link: Link, tokens = memoryTokens()) => createAdapter(link, tokens).read().then(() => { throw new Error('should fail'); }, (e: unknown) => e);

describe('a device that misbehaves', () => {
  it.each([
    ['a web page instead of data', 200, '<html>router</html>'], ['half an answer', 200, '{"active_power_w": 4'], ['another kind of device', 200, '{"hallo": 1}'],
    ['text where a number belongs', 200, '{"active_power_w": "veel"}'], ['an empty answer', 200, '']
  ])('gives %s', async (_name, status, body) => {
    const host = await web((_req, res) => res.writeHead(status).end(body));
    for (const link of [{ type: 'homewizard', host }, { type: 'hue', host, key: 'x' }, { type: 'huesync', host, token: 'x' }, { type: 'homeassistant', url: host, token: 'x', entities: { state: 'a.b' } }] as Link[]) {
      expect(problemIn(await failure(link))).toBe('Onbekend antwoord. Klopt het adres?');
    }
    expect(await failure({ type: 'daikin', host })).toBeInstanceOf(Error);
  });
  it('refuses the key', async () => {
    const host = await web((_req, res) => res.writeHead(403).end('{}'));
    expect(problemIn(await failure({ type: 'hue', host, key: 'oud', control: false }))).toMatch(/Geen toegang/);
  });
  it('sends its answer drop by drop', async () => {
    const host = await web((_req, res) => { const t = setInterval(() => res.write(' '), 20); res.on('close', () => clearInterval(t)); });
    const error = await localRequest(host, { timeout: 200 }).catch((e: unknown) => e);
    expect(problemIn(error)).toBeNull();
    expect((error as Error).message).toBe('geen antwoord');
  });
  it('never stops sending', async () => {
    const host = await web((_req, res) => { const more = () => { while (!res.destroyed && res.write('x'.repeat(65_536))); }; res.on('drain', more); more(); });
    await expect(localRequest(host)).rejects.toThrow('onverwacht antwoord');
  });
  it('breaks off the connection to the inverter halfway', async () => {
    const port = await listen(createServer((s) => { s.on('error', () => undefined); s.once('data', (d) => s.end(d.subarray(0, 5))); }));
    expect(problemIn(await failure({ type: 'solaredge', host: '127.0.0.1', port, unit: 1 }))).toBeNull();
  });
});

it('stops asking Bosch for a new login after a refusal', async () => {
  let asked = 0;
  const base = await web((_req, res) => { asked++; res.writeHead(400).end('{"error":"invalid_grant"}'); });
  const tokens = memoryTokens({ homeconnect: { access: 'a', refresh: 'oud', expires: 0 } });
  const dishwasher = createAdapter({ type: 'homeconnect', clientId: 'x', appliance: 'Dishwasher', base, control: false, button: false }, tokens);
  for (let i = 0; i < 3; i++) await expect(dishwasher.read()).rejects.toThrow('koppel de vaatwasser opnieuw');
  expect(asked).toBe(1);
  tokens.set('homeconnect', { access: 'a', refresh: 'nieuw', expires: 0 });
  await expect(dishwasher.read()).rejects.toThrow();
  expect(asked).toBe(2);
});

it('keeps the last value for a while, asks less often and recovers', async () => {
  let ok = true;
  const host = await web((_req, res) => (ok ? res.end('{"active_power_w": 400}') : res.destroy()));
  const hub = new Hub(parseConfig({ devices: [{ id: 'p1', kind: 'grid', name: 'Meter', link: { type: 'homewizard', host } }] }), memoryTokens(), false);
  await hub.poll(true);
  ok = false;
  await hub.poll(true);
  expect(hub.devices()[0]).toMatchObject({ availability: 'live', problem: null, report: { power: { value: 400 } } });
  expect(hub.devices(Date.now() + 60_000)[0]!.availability).toBe('stale');
  expect(hub.devices(Date.now() + 3_600_000)[0]).toMatchObject({ availability: 'offline', report: {} });
  ok = true;
  await hub.poll(true);
  expect(hub.devices()[0]).toMatchObject({ availability: 'live', problem: null });
  expect([0, 1, 2, 9].map((n) => pause(5000, n))).toEqual([5000, 10_000, 20_000, 60_000]);
  expect(pause(240_000, 9)).toBe(240_000);
});

it('only skips the certificate check inside the home', () => {
  expect(['192.168.1.5', '10.0.0.2', '172.20.0.1', '127.0.0.1', '[fe80::1]', '[fd12::1]', 'homeassistant.local', 'bridge'].every(isHome)).toBe(true);
  expect(['ha.example.com', '8.8.8.8', '172.32.0.1', '[2001:db8::1]', 'local.example.com'].some(isHome)).toBe(false);
});

it('never shows an address or key in a problem', () => {
  expect(problemIn(new Error('something odd at 192.0.2.7 with key abc'))).toBe('Uitlezen lukt niet');
});

it('still starts when a file is damaged, and keeps that file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  writeFileSync(join(dir, 'tokens.json'), '{"hal');
  const tokens = fileTokens(join(dir, 'tokens.json'));
  expect(tokens.get('homeconnect')).toBeUndefined();
  tokens.set('a', { access: 'x', refresh: '', expires: 0 });
  // another process sees it, and what that process adds is not lost
  const other = fileTokens(join(dir, 'tokens.json'));
  other.set('b', { access: 'y', refresh: '', expires: 0 });
  expect([tokens.get('a')!.access, tokens.get('b')!.access]).toEqual(['x', 'y']);
  expect(readdirSync(dir)).toContain('tokens.json.kapot');
});

it('does not learn the use inside the house while the panels are unknown', () => {
  const h = new History(mkdtempSync(join(tmpdir(), 'wattf-'))), start = Date.UTC(2027, 0, 12, 23), quarter = 900_000;
  for (let i = 0; i <= 5 * 96; i++) h.add({ at: start + i * quarter, imported: i * 0.1, exported: 0, sun: null });
  expect(h.pattern(start + 121 * 4 * quarter, true).every((x) => x === null)).toBe(true);
});

describe('answers in the shape real devices give', () => {
  it('reads a P1 meter with phases, tariffs and gas, but without voltage', async () => {
    const host = await web((_req, res) => res.end(JSON.stringify({
      smr_version: 50, meter_model: 'Voorbeeld', total_power_import_t1_kwh: 1000.5, total_power_import_t2_kwh: 2000, total_power_export_t1_kwh: 10, total_power_export_t2_kwh: 20,
      active_power_w: -120, active_power_l1_w: 80, active_power_l2_w: -300, active_power_l3_w: 100, active_voltage_l1_v: null, total_gas_m3: 12.3, external: []
    })));
    expect(await createAdapter({ type: 'homewizard', host }, memoryTokens()).read()).toEqual({ power: { value: -120, quality: 'measured' }, phases: [80, -300, 100], importKwh: 3000.5, exportKwh: 30 });
  });
  it('explains that the inverter hangs up before the first answer', async () => {
    const port = await listen(createServer((s) => { s.on('error', () => undefined); s.destroy(); }));
    expect(problemIn(await failure({ type: 'solaredge', host: '127.0.0.1', port, unit: 1 }))).toMatch(/verbreekt de verbinding/);
  });
  it('explains that an air conditioner has no local connection', async () => {
    const host = await web((_req, res) => res.writeHead(404).end());
    expect(problemIn(await failure({ type: 'daikin', host }))).toMatch(/Home Assistant/);
  });
  it('tries the newer Daikin address when the older one hangs up', async () => {
    const asked: string[] = [];
    const host = await web((req, res) => { asked.push(req.url ?? ''); if (req.url?.startsWith('/aircon')) res.destroy(); else res.writeHead(404).end(); });
    await failure({ type: 'daikin', host });
    expect(asked).toEqual(['/aircon/get_control_info', '/dsiot/multireq']);
  });
});
