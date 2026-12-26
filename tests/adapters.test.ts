import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAdapter } from '../server/adapters/index.ts';
import { parseModern } from '../server/adapters/daikin.ts';
import { parseEntities } from '../server/adapters/homeassistant.ts';
import { homewizard } from '../server/adapters/homewizard.ts';
import { parseInverter } from '../server/adapters/solaredge.ts';
import { startFakeHome, type FakeHome } from '../server/sim/devices.ts';
import { houseAt, type HouseState } from '../server/sim/house.ts';
import { memoryTokens } from '../server/tokens.ts';

let home: FakeHome, state: HouseState;
beforeAll(async () => { state = houseAt(21, { temperature: -2, sun: 1.5 }); home = await startFakeHome(() => state); });
afterAll(() => home.close());

const read = (id: string) => createAdapter(home.config.devices.find((d) => d.id === id)!.link!, home.tokens).read();

describe('every connection against an imitated device', () => {
  it('HomeWizard P1', async () => {
    const report = await read('p1');
    expect(report.power).toEqual({ value: Math.round((state.use - 1.5) * 1000), quality: 'measured' });
    expect(report.importKwh).toBeGreaterThan(4000);
  });
  it('SolarEdge', async () => expect(await read('solar')).toMatchObject({ activity: 'running', power: { value: 1500, quality: 'measured' } }));
  it('Philips Hue', async () => {
    const report = await read('lights');
    expect(report.rooms!.map((r) => [r.name, r.on, r.lamps])).toEqual([['Kamer A', true, 4], ['Kamer B', true, 4], ['Woonkamer', true, 5], ['Tuin', true, 2]]);
    expect(report.power).toEqual({ value: 15 * 9, quality: 'estimated' });
  });
  it('Bosch dishwasher', async () => {
    expect(await read('dishwasher')).toEqual({ activity: 'on', door: 'closed' });
    state = { ...state, dishwasher: 'Run' };
    expect(await read('dishwasher')).toEqual({ activity: 'running', door: 'closed', program: 'Eco', minutesLeft: 90 });
  });
  it('refreshes the Home Connect token when it has expired', async () => {
    const tokens = memoryTokens({ homeconnect: { access: 'oud', refresh: 'voorbeeld-nieuw', expires: 0 } });
    await createAdapter(home.config.devices.find((d) => d.id === 'dishwasher')!.link!, tokens).read();
    expect(tokens.get('homeconnect')!.access).toBe('voorbeeld');
  });
  it('Daikin with older and newer firmware', async () => {
    expect(await read('airco-1')).toMatchObject({ activity: 'off', temperature: 19, outside: -2, target: 21 });
    expect(await read('airco-2')).toMatchObject({ activity: 'off', temperature: 19, outside: -2, target: 19, power: { value: 0, quality: 'measured' } });
  });
  it('Home Assistant', async () => {
    expect(await read('heatpump')).toMatchObject({ activity: 'on', temperature: 19, target: 19.5, power: { quality: 'reported' } });
    await expect(read('apple-tv-2')).rejects.toThrow('niet bereiken');
  });
  it('LG, PlayStation and Sync Box', async () => {
    expect([await read('tv-1'), await read('ps5'), await read('syncbox')]).toEqual([{ activity: 'on' }, { activity: 'standby' }, { activity: 'on' }]);
  });
  it('reports an error instead of a value when a device does not answer', async () => {
    for (const id of ['p1', 'solar', 'lights', 'ps5']) { home.broken.add(id === 'lights' ? 'hue' : id); await expect(read(id)).rejects.toThrow(); }
    home.broken.clear();
  });
  it('has only sent read requests', () => {
    const writes = home.requests.filter((r) => !(r.method === 'GET' || r.method === 'functie 3' || r.method === 'SRCH' || r.path === '/dsiot/multireq' || r.path === '/security/oauth/token'
      || r.method === 'register' || r.path.endsWith('/getPowerState')));
    expect(writes).toEqual([]);
    expect(home.requests.length).toBeGreaterThan(20);
  });
});

describe('answers that need care', () => {
  const inverter = (values: Record<number, number>) => {
    const data = new DataView(new ArrayBuffer(80));
    for (const [r, v] of Object.entries({ 40069: 103, ...values })) data.setInt16((Number(r) - 40069) * 2, v);
    return data;
  };
  it('applies SunSpec scale factors and does not turn "unknown" into zero', () => {
    expect(parseInverter(inverter({ 40083: 2071, 40084: -1, 40107: 4 })).power!.value).toBeCloseTo(207.1);
    expect(parseInverter(inverter({ 40083: -32768, 40107: 7 })).power).toBeUndefined();
    expect(() => parseInverter(inverter({ 40069: 5 }))).toThrow();
  });
  it('reads temperatures below zero and power steps from Daikin', () => {
    const tree = (fr: string, root: string, group: string, leaf: object) => ({ fr, pc: { pn: 'dgc_status', pch: [{ pn: root, pch: [{ pn: group, pch: [leaf] }] }] } });
    const report = parseModern({ responses: [
      { fr: '/dsiot/edge/adr_0100.dgc_status', pc: { pn: 'dgc_status', pch: [{ pn: 'e_1002', pch: [{ pn: 'e_A002', pch: [{ pn: 'p_01', pv: '01' }] }, { pn: 'e_A00B', pch: [{ pn: 'p_01', pv: 'F7' }] }] }] } },
      tree('/dsiot/edge/adr_0200.dgc_status', 'e_1003', 'e_A005', { pn: 'p_01', pv: '4B0000', md: { st: 17 } })
    ] });
    expect(report).toMatchObject({ activity: 'on', temperature: -9, power: { value: 750 } });
    expect(report.target).toBeUndefined();
  });
  it('keeps unknown Home Assistant values unknown', () => {
    const report = parseEntities({ state: { state: 'vreemd', attributes: {} }, power: { state: 'unknown', attributes: {} }, temperature: { state: '', attributes: {} } });
    expect(report.activity).toBe('unknown');
    expect(report.power).toBeUndefined();
    expect(report.temperature).toBeUndefined();
  });
  it('talks to HomeWizard v2 over https with its own certificate', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wattf-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k'), '-out', join(dir, 'c'), '-days', '1', '-subj', '/CN=appliance'], { stdio: 'ignore' });
    const server = https.createServer({ key: readFileSync(join(dir, 'k')), cert: readFileSync(join(dir, 'c')) }, (req, res) => {
      res.end(JSON.stringify(req.headers.authorization === 'Bearer t' && req.headers['x-api-version'] === '2' ? { power_w: -543, energy_import_kwh: 1, energy_export_kwh: 2 } : {}));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    expect(await homewizard({ host: `127.0.0.1:${(server.address() as AddressInfo).port}`, token: 't' }).read()).toEqual({ power: { value: -543, quality: 'measured' }, importKwh: 1, exportKwh: 2 });
    server.close();
  });
});
