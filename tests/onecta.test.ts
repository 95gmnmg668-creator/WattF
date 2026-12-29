import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aircosIn, onecta, pairOnecta, parseAirco, parseHome, parseTank } from '../server/adapters/onecta.ts';
import { Months } from '../server/months.ts';
import { knownAircos, linkBoiler, startMeter } from '../server/meter.ts';
import { problemIn } from '../server/problem.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { memoryTokens } from '../server/tokens.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { details } from '../web/src/deviceText.ts';
import { market, weather } from './helpers.ts';

/** An answer in the shape Daikin uses, with invented values. */
const answer = ({ mode = 'reheatOnly', on = 'on', settable = true, up = true, warm = 43, room = 20.5 as number | null, season = 'heating', airco = 'on' } = {}) => [
  { id: 'AB-12', deviceModel: 'dx4', isCloudConnectionUp: { settable: false, value: true }, managementPoints: [{ embeddedId: 'climateControl', managementPointType: 'climateControl', name: { value: 'Zolder' }, onOffMode: { value: airco }, operationMode: { value: 'cooling' }, sensoryData: { value: { roomTemperature: { value: 26 }, outdoorTemperature: { value: 30 } } }, temperatureControl: { value: { operationModes: { cooling: { setpoints: { roomTemperature: { value: 23, settable: true } } } } } } }] },
  { id: 'cd-34', deviceModel: 'dx23', isCloudConnectionUp: { settable: false, value: false }, managementPoints: [{ embeddedId: 'gateway', managementPointType: 'gateway' }] },
  { id: 'lucht', deviceModel: 'air-purifier', isCloudConnectionUp: { value: true }, managementPoints: [{ managementPointType: 'climateControl', onOffMode: { value: 'on' }, sensoryData: { value: { roomTemperature: { value: 21 } } } }] },
  { id: 'pomp', deviceModel: 'Altherma', isCloudConnectionUp: { settable: false, value: up }, managementPoints: [
    {
      embeddedId: 'climateControlMainZone', managementPointType: 'climateControl', onOffMode: { settable: true, value: 'on' }, operationMode: { settable: true, value: season, values: ['auto', 'heating', 'cooling'] },
      sensoryData: { settable: false, value: { ...(room != null && { roomTemperature: { settable: false, value: room } }), outdoorTemperature: { settable: false, value: 4 }, leavingWaterTemperature: { settable: false, value: 35 } } },
      temperatureControl: { settable: true, value: { operationModes: Object.fromEntries(['auto', 'heating', 'cooling'].map((mode) => [mode, { setpoints: { ...(room != null && { roomTemperature: { settable: true, value: mode === 'cooling' ? 25 : 20, minValue: 12, maxValue: 30, stepValue: 0.5 } }), leavingWaterOffset: { settable: true, value: 0 } } }])) } }
    },
    {
      embeddedId: 'domesticHotWaterTank', managementPointType: 'domesticHotWaterTank',
      heatupMode: { settable: false, value: mode, values: ['reheatOnly', 'reheatSchedule', 'scheduleOnly'] }, onOffMode: { settable: true, value: on, values: ['off', 'on'] },
      sensoryData: { ref: '#sensoryData', settable: false, value: { tankTemperature: { settable: false, value: warm, minValue: -127, maxValue: 127, stepValue: 1 } } },
      temperatureControl: { ref: '#temperatureControl', settable: true, value: { operationModes: { heating: { setpoints: { domesticHotWaterTemperature: { settable, value: 50, minValue: 30, maxValue: 60, stepValue: 1 } } } } } }
    }
  ] }
];

/** Imitates Daikin: a code and every refresh token work once, as with the real service. */
async function fakeDaikin() {
  const requests: string[] = [];
  let valid = 'code-1', count = 0, limited = false, body: unknown = answer();
  const server = http.createServer((req, res) => {
    let text = '';
    req.on('data', (c) => { text += c; }).on('end', () => {
      requests.push(`${req.method} ${req.url}`);
      const reply = (status: number, data: unknown, headers = {}) => res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(data));
      if (req.url === '/oidc/token') {
        const form = new URLSearchParams(text);
        if (form.get('client_secret') !== 'geheim' || (form.get('code') ?? form.get('refresh_token')) !== valid) return reply(400, { error: 'invalid_grant' });
        if (form.get('code') && form.get('redirect_uri') !== 'https://example.com/') return reply(400, { error: 'invalid_grant' });
        valid = `refresh-${++count}`;
        return reply(200, { access_token: `access-${count}`, refresh_token: valid, expires_in: 3600 });
      }
      if (req.headers.authorization !== `Bearer access-${count}`) return reply(401, {});
      return limited ? reply(429, {}, { 'retry-after': '600' }) : reply(200, body);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { options: { clientId: 'voorbeeld', clientSecret: 'geheim', base: url, login: `${url}/oidc` }, requests, limit(on: boolean) { limited = on; }, say(data: unknown) { body = data; }, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

/** Moves the clock on, because one answer from Daikin counts for a minute. */
const later = (ms: number, from = Date.now()) => { vi.useFakeTimers({ toFake: ['Date'], now: from + ms }); };

let daikin: Awaited<ReturnType<typeof fakeDaikin>>, link: URL;
/** Does what the browser does: lands on the address that belongs to the link WattF showed. */
const agree = async () => `${link.searchParams.get('redirect_uri')}?code=code-1&state=${link.searchParams.get('state')}`;
beforeEach(async () => {
  daikin = await fakeDaikin();
  vi.spyOn(console, 'log').mockImplementation((text: string) => { link = new URL(text.split('\n')[1]!); });
});
afterEach(async () => { vi.restoreAllMocks(); vi.useRealTimers(); await daikin.close(); });

describe('login at Daikin', () => {
  it('logs in, reads the boiler and only ever asks', async () => {
    const tokens = memoryTokens();
    await pairOnecta(daikin.options, tokens, agree);
    expect(link.searchParams.get('scope')).toBe('openid onecta:basic.integration offline_access');
    expect(link.href).not.toContain('geheim');
    expect(await onecta(daikin.options, tokens).read()).toEqual({ activity: 'on', temperature: 43, target: 50, adjustable: true, range: { min: 50, max: 60, step: 1 }, heats: 'always' });
    expect(daikin.requests).toEqual(['POST /oidc/token', 'GET /v1/gateway-devices']);
  });
  it('explains what is wrong with a pasted address, without asking Daikin', async () => {
    const pasting = (text: string) => pairOnecta(daikin.options, memoryTokens(), async () => text);
    await expect(pasting('')).rejects.toThrow('geen code');
    await expect(pasting('https://example.com/?error=access_denied')).rejects.toThrow('geen toestemming');
    await expect(pasting('https://example.com/?code=code-1&state=oud')).rejects.toThrow('eerdere poging');
    expect(daikin.requests).toEqual([]);
  });
  it('stores nothing when the secret is wrong', async () => {
    const tokens = memoryTokens();
    await expect(pairOnecta({ ...daikin.options, clientSecret: 'fout' }, tokens, agree)).rejects.toThrow('Client Secret');
    expect(tokens.get('onecta')).toBeUndefined();
  });
});

describe('keeping the link', () => {
  it('keeps the new login each time it is renewed', async () => {
    const tokens = memoryTokens();
    await pairOnecta(daikin.options, tokens, agree);
    const boiler = onecta(daikin.options, tokens);
    for (const n of [2, 3]) {
      tokens.set('onecta', { ...tokens.get('onecta')!, expires: 0 });
      later(n * 60_000);
      await boiler.read();
      expect(tokens.get('onecta')).toMatchObject({ access: `access-${n}`, refresh: `refresh-${n}` });
    }
  });
  it('recovers by itself when Daikin withdraws the access early', async () => {
    const tokens = memoryTokens();
    await pairOnecta(daikin.options, tokens, agree);
    tokens.set('onecta', { ...tokens.get('onecta')!, access: 'ingetrokken' });
    const boiler = onecta(daikin.options, tokens);
    await expect(boiler.read()).rejects.toThrow('401');
    later(61_000);
    expect(await boiler.read()).toMatchObject({ temperature: 43 });
  });
  it('asks once with a refused login and then says to link again', async () => {
    const boiler = onecta(daikin.options, memoryTokens({ onecta: { access: '', refresh: 'verlopen', expires: 0 } }));
    const failure = await boiler.read().catch((e: unknown) => e);
    expect(problemIn(failure)).toMatch(/Koppel het apparaat opnieuw/);
    later(61_000);
    await expect(boiler.read()).rejects.toThrow('opnieuw');
    expect(daikin.requests).toEqual(['POST /oidc/token']);
  });
  it('stays silent for as long as Daikin asks after the daily limit', async () => {
    const tokens = memoryTokens();
    await pairOnecta(daikin.options, tokens, agree);
    const boiler = onecta(daikin.options, tokens), asked = daikin.requests.length, start = Date.now();
    daikin.limit(true);
    expect(problemIn(await boiler.read().catch((e: unknown) => e))).toMatch(/probeert het later vanzelf/);
    daikin.limit(false);
    later(590_000, start);
    await expect(boiler.read()).rejects.toThrow('daglimiet');
    expect(daikin.requests.length).toBe(asked + 1);
    later(660_000, start);
    expect(await boiler.read()).toMatchObject({ temperature: 43 });
  });
  it('gets the tank and the room from one request', async () => {
    const tokens = memoryTokens();
    await pairOnecta(daikin.options, tokens, agree);
    const read = await Promise.all((['tank', 'home'] as const).map((part) => onecta({ ...daikin.options, part }, tokens).read()));
    expect(read.map((r) => r.temperature)).toEqual([43, 20.5]);
    expect(daikin.requests.filter((r) => r.startsWith('GET')).length).toBe(1);
  });
  it('stays under the daily limit of 200 requests', () => expect(86_400_000 / onecta(daikin.options, memoryTokens()).everyMs).toBeLessThanOrEqual(96));
});

describe('what Daikin tells', () => {
  it('knows how the water is heated and whether the temperature can be changed', () => {
    expect(parseTank(answer({ mode: 'reheatSchedule', settable: false }))).toMatchObject({ heats: 'both', adjustable: false });
    expect(parseTank(answer({ mode: 'scheduleOnly' }))).toMatchObject({ heats: 'schedule' });
    expect(parseTank(answer({ mode: 'iets nieuws' })).heats).toBeUndefined();
    expect(parseTank(answer({ on: 'off' }))).toEqual({ activity: 'off', temperature: 43 });
  });
  it('reads the thermostat, not the air conditioner', () => {
    expect(parseHome(answer())).toEqual({ activity: 'on', temperature: 20.5, outside: 4, target: 20, adjustable: true, range: { min: 16, max: 23, step: 0.5 } });
    expect(parseHome(answer({ season: 'cooling' })).target).toBeUndefined();
    expect(parseHome(answer({ room: null }))).toEqual({ activity: 'on', temperature: undefined, outside: 4 });
  });
  it('finds the air conditioners, also the one that is offline, and no other devices', () => {
    expect(aircosIn(answer())).toEqual([{ gateway: 'AB-12', name: 'Zolder' }, { gateway: 'cd-34', name: '' }]);
  });
  it('reads an air conditioner, and nothing of one that is offline', () => {
    expect(parseAirco(answer(), 'AB-12')).toEqual({ activity: 'on', mode: 'cooling', temperature: 26, outside: 30, target: 23, adjustable: true, range: { min: 16, max: 30, step: 0.5 } });
    expect(parseAirco(answer({ airco: 'off' }), 'AB-12')).toEqual({ activity: 'off', temperature: 26, outside: 30 });
    expect(parseAirco(answer(), 'cd-34')).toEqual({ activity: 'offline' });
    expect(() => parseAirco(answer(), 'weg')).toThrow('niet meer');
  });
  it('shows no old values when the heat pump is offline', () => {
    try { parseTank(answer({ up: false })); expect.unreachable(); } catch (e) { expect(problemIn(e)).toBeNull(); }
  });
  it('says so when there is no boiler in the account', () => {
    expect(() => parseTank([])).toThrow('Onecta-app');
    expect(() => parseTank(answer().slice(0, 1))).toThrow('geen boiler');
  });
});

it('keeps the known air conditioners when Daikin does not answer', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), before = [{ gateway: 'cd-34', name: 'Slaapkamer' }];
  expect(await knownAircos(daikin.options, mkdtempSync(join(tmpdir(), 'wattf-airco-')), before)).toEqual(before);
  expect(warn).toHaveBeenCalled();
});

it('shows the boiler next to the meter, and changes nothing', async () => {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), dir = mkdtempSync(join(tmpdir(), 'wattf-boiler-'));
  const p1 = (home.config.devices[0]!.link as { host: string }).host, boiler = { ...daikin.options, litres: 180 };
  expect(await linkBoiler(boiler, dir, agree)).toMatchObject({ temperature: 43 });
  const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24) };
  const aircos = await knownAircos(boiler, dir, [{ gateway: 'cd-34', name: 'Slaapkamer' }]), running = await startMeter(p1, { dir, sources, boiler, aircos });
  const texts = async (data: unknown) => {
    daikin.say(data);
    later(120_000);
    await running.engine.hub.poll(true);
    const state = running.engine.state();
    return { state, shown: new Map(details(state.devices.find((d) => d.id === 'boiler')!, state)) };
  };
  const { state, shown } = await texts(answer());
  expect(state.devices.find((d) => d.id === 'boiler')).toMatchObject({ availability: 'live', via: 'Daikin Onecta' });
  expect(state.plan.advice.some((a) => a.id === 'boiler')).toBe(true);
  expect(shown.get('Warmt op')).toBe('Vanzelf, zodra het water afkoelt');
  expect(shown.get('Ingesteld')).toContain('50');
  expect((await texts(answer({ settable: false }))).shown.get('Later bedienen')).toMatch(/^Kan nu niet/);
  const airco = (id: string) => new Map(details(state.devices.find((d) => d.id === id)!, state));
  expect(state.devices.filter((d) => d.kind === 'airco').map((d) => d.name)).toEqual(['Airco Zolder', 'Airco Slaapkamer']);
  expect(airco('airco-ab12').get('Nu')).toBe('Koelt');
  expect(airco('airco-ab12').get('Binnen gemeten')).toBe('26 °C');
  expect(airco('airco-cd34').get('Nu')).toBe('Offline');
  expect(airco('airco-cd34').get('Let op')).toMatch(/geen verbinding/);
  const before = daikin.requests.length;
  await texts(answer());
  expect(daikin.requests.length).toBe(before + 1);
  const room = (s: typeof state) => new Map(details(s.devices.find((d) => d.id === 'heating')!, s));
  expect(room(state).get('Nu')).toBe('20,5 °C');
  expect(room((await texts(answer({ room: null }))).state).get('Binnen gemeten')).toBe('Daikin geeft de kamertemperatuur niet door');
  expect(shown.get('Verbruik per maand')).toBe('Daikin meldt het niet');
  const body = answer(), tank = body.at(-1)!.managementPoints[1]!, m = Array.from({ length: 24 }, (_, i) => (i === 2 ? 23 : null));
  const told = await texts([...body.slice(0, -1), { ...body.at(-1)!, managementPoints: [body.at(-1)!.managementPoints[0]!, { ...tank, consumptionData: { value: { electrical: { heating: { m } } } } }] }]);
  expect(told.shown.get('Verbruik per maand')).toBe(`Bewaard vanaf maart ${Number(localDate(Date.now()).slice(0, 4)) - 1}`);
  expect(told.state.devices.find((d) => d.id === 'boiler')!.report.months).toBeUndefined();
  const off = await texts(answer({ on: 'off' }));
  expect(off.shown.get('Warmt op')).toBe('Nee, warm water staat uit');
  expect(off.state.plan.advice.some((a) => a.id === 'boiler')).toBe(false);
  await running.stop();
  // written when WattF stops, not only once a minute
  expect(new Months(dir).since('boiler')).toMatch(/-03$/);
  await home.close();
  expect(new Set(daikin.requests)).toEqual(new Set(['POST /oidc/token', 'GET /v1/gateway-devices']));
  expect(new Set(home.requests.map((r) => r.device))).toEqual(new Set(['p1']));
});
