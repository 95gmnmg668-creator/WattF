import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onecta, type Part } from '../server/adapters/onecta.ts';
import { createApp } from '../server/app.ts';
import { CommandLog } from '../server/control/log.ts';
import { OnectaControl, type Wish } from '../server/control/onecta.ts';
import { startMeter } from '../server/meter.ts';
import { problemIn } from '../server/problem.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens, memoryTokens, type TokenStore } from '../server/tokens.ts';
import { aircoMode } from '../shared/shortcuts.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { State } from '../shared/types.ts';
import { startDaikin, daikinToken } from './daikin.ts';
import { market, weather } from './helpers.ts';

let daikin: Awaited<ReturnType<typeof startDaikin>>, tokens: TokenStore, log: CommandLog;
beforeEach(async () => { daikin = await startDaikin(); tokens = memoryTokens({ onecta: daikinToken() }); log = new CommandLog(null); });
afterEach(async () => { vi.useRealTimers(); vi.restoreAllMocks(); await daikin.close(); });

const control = (part: Part, gateway = 'ab-12') => new OnectaControl({ device: 'x', part, gateway, link: daikin.options, tokens, log, wait: async () => {} });
/** Sends it, waits for the outcome and tells how it ended. */
async function ask(part: Part, wish: Wish, gateway?: string) {
  const c = control(part, gateway);
  await c.set(wish, 'person');
  await c.settled;
  expect(c.busy).toBe(false);
  return log.last('x')!;
}
const AIRCO = 'PATCH /v1/gateway-devices/ab-12/management-points/climateControl/characteristics', PUMP = 'PATCH /v1/gateway-devices/pomp/management-points';

describe('operating through Daikin', () => {
  it.each([['airco', { on: true }], ['airco', { on: true, mode: 'cooling' }], ['home', { target: 21 }], ['tank', { target: 53 }]] as [Part, Wish][])('sends nothing when operating is turned off while it looks: %s %j', async (part, wish) => {
    let allowed = true;
    const c = new OnectaControl({ device: 'x', part, gateway: 'ab-12', link: daikin.options, tokens, log, looked: async () => { allowed = false; } });
    expect(await c.set(wish, 'person', { allowed: () => allowed })).toMatchObject({ status: 'failed', kept: 'off' });
    expect([daikin.writes, c.busy]).toEqual([[], false]);
  });
  it('sends nothing when the temperature is not what it should be', async () => {
    const c = control('tank');
    expect(await c.set({ target: 55 }, 'rule', { expected: 48 })).toMatchObject({ status: 'failed', kept: 'changed' });
    // also when it happens to be there already: someone else chose that
    expect(await c.set({ target: 52 }, 'rule', { expected: 48 })).toMatchObject({ kept: 'changed' });
    expect(daikin.writes).toEqual([]);
  });
  it('turns an air conditioner on and off, and sets its temperature', async () => {
    expect(await ask('airco', { on: true })).toMatchObject({ status: 'confirmed', action: 'on' });
    expect(await ask('airco', { target: 22.5 })).toMatchObject({ status: 'confirmed', action: 'set', value: 22.5 });
    expect((await ask('airco', { on: false })).status).toBe('confirmed');
    expect(daikin.writes).toEqual([
      { path: `${AIRCO}/onOffMode`, body: { value: 'on' } },
      { path: `${AIRCO}/temperatureControl`, body: { value: 22.5, path: '/operationModes/heating/setpoints/roomTemperature' } },
      { path: `${AIRCO}/onOffMode`, body: { value: 'off' } }
    ]);
  });
  it.each(['fanOnly', 'heating', 'cooling', 'dry', 'auto'])('turns an air conditioner off, whatever it does: %s', async (mode) => {
    Object.assign(daikin.airco, { on: true, mode, streamer: 'on' });
    expect((await ask('airco', { on: false })).status).toBe('confirmed');
    expect(daikin.writes).toEqual([{ path: `${AIRCO}/onOffMode`, body: { value: 'off' } }]);
  });
  it('turns it off without waiting until Daikin confirms the command before it, and nothing else', async () => {
    const waiting: (() => void)[] = [], c = new OnectaControl({ device: 'x', part: 'airco', gateway: 'ab-12', link: daikin.options, tokens, log, wait: () => new Promise((r) => { waiting.push(r); }) });
    await c.set({ on: true, mode: 'fanOnly' }, 'person');
    const first = c.settled;
    expect(await c.set({ fan: 'quiet' }, 'person')).toBeNull();
    expect(await c.set({ on: true, mode: 'heating' }, 'person')).toBeNull();
    // Daikin does not know yet that it is on
    daikin.airco.on = false;
    const both = [c.set({ on: false }, 'person'), c.set({ on: false }, 'person')];
    expect(await both[0]).toMatchObject({ action: 'off', status: 'sent' });
    expect(await both[1]).toBeNull();
    expect(daikin.writes.map((w) => w.body.value)).toEqual(['fanOnly', 'on', 'off']);
    // the first command no longer has a say
    waiting[0]!();
    await first;
    expect([c.busy, log.last('x')!.status]).toEqual([true, 'sent']);
    waiting[1]!();
    await c.settled;
    expect([c.busy, log.last('x')!.status]).toEqual([false, 'confirmed']);
  });
  it('chooses heating or cooling before it turns on, and only when that differs', async () => {
    daikin.airco.mode = 'cooling';
    expect((await ask('airco', { on: true, mode: 'heating' })).status).toBe('confirmed');
    expect((await ask('airco', { on: false })).status).toBe('confirmed');
    expect((await ask('airco', { on: true, mode: 'heating' })).status).toBe('confirmed');
    expect(daikin.writes).toEqual([
      { path: `${AIRCO}/operationMode`, body: { value: 'heating' } }, { path: `${AIRCO}/onOffMode`, body: { value: 'on' } },
      { path: `${AIRCO}/onOffMode`, body: { value: 'off' } }, { path: `${AIRCO}/onOffMode`, body: { value: 'on' } }
    ]);
  });
  it('goes from cooling to heating while it stays on', async () => {
    Object.assign(daikin.airco, { on: true, mode: 'cooling' });
    expect((await ask('airco', { on: true, mode: 'heating' })).status).toBe('confirmed');
    expect(daikin.writes).toEqual([{ path: `${AIRCO}/operationMode`, body: { value: 'heating' } }]);
  });
  it('never turns on when heating or cooling could not be chosen', async () => {
    daikin.airco.mode = 'cooling';
    for (const how of [403, 500, 'lose answer', 'ignore'] as const) {
      daikin.onCommand = how;
      daikin.airco.mode = 'cooling';
      const last = await ask('airco', { on: true, mode: 'heating' });
      expect(last.status, String(how)).toBe('failed');
      expect(daikin.airco.on).toBe(false);
    }
    expect(daikin.writes.map((w) => w.path.split('/').at(-1))).toEqual(['operationMode', 'operationMode', 'operationMode', 'operationMode', 'onOffMode']);
  });
  it('only blows, with a speed, and cleans the air', async () => {
    expect((await ask('airco', { on: true, mode: 'fanOnly' })).status).toBe('confirmed');
    expect(await ask('airco', { fan: 3 })).toMatchObject({ status: 'confirmed', action: 'set', fan: 3 });
    expect((await ask('airco', { fan: 5 })).status).toBe('confirmed');
    expect((await ask('airco', { fan: 'quiet' })).status).toBe('confirmed');
    expect(await ask('airco', { purify: true })).toMatchObject({ status: 'confirmed', purify: true });
    const speed = '/operationModes/fanOnly/fanSpeed';
    expect(daikin.writes).toEqual([
      { path: `${AIRCO}/operationMode`, body: { value: 'fanOnly' } }, { path: `${AIRCO}/onOffMode`, body: { value: 'on' } },
      { path: `${AIRCO}/fanControl`, body: { value: 'fixed', path: `${speed}/currentMode` } }, { path: `${AIRCO}/fanControl`, body: { value: 3, path: `${speed}/modes/fixed` } },
      { path: `${AIRCO}/fanControl`, body: { value: 5, path: `${speed}/modes/fixed` } },
      { path: `${AIRCO}/fanControl`, body: { value: 'quiet', path: `${speed}/currentMode` } },
      { path: `${AIRCO}/streamerMode`, body: { value: 'on' } }
    ]);
  });
  it('sends no speed or air cleaning that this air conditioner does not have, or while it is off', async () => {
    expect((await ask('airco', { fan: 3 })).reason).toContain('staat uit');
    expect((await ask('airco', { purify: true })).reason).toContain('staat uit');
    daikin.airco.on = true;
    for (const fan of [0, 6, 2.5]) expect((await ask('airco', { fan })).reason).toContain('kan nu niet');
    daikin.airco.plain = true;
    expect((await ask('airco', { fan: 3 })).reason).toContain('kan nu niet');
    expect((await ask('airco', { purify: true })).reason).toContain('geen luchtzuivering');
    expect((await ask('tank', { purify: true })).reason).toContain('alleen bij een airco');
    expect(daikin.writes).toEqual([]);
  });
  it('tells the speed and the air cleaning only when there is something to choose', async () => {
    const read = () => onecta({ ...daikin.options, part: 'airco', gateway: 'ab-12' }, memoryTokens({ onecta: daikinToken() })).read();
    const modes = ['heating', 'cooling', 'fanOnly'];
    let report = await read();
    expect(report).toMatchObject({ activity: 'off', modes, purifies: false });
    expect(report.fan).toBeUndefined();
    Object.assign(daikin.airco, { on: true, fan: 'fixed', level: 4, streamer: 'on' });
    expect(await read()).toMatchObject({ purifies: true, fan: { now: 4, can: ['auto', 'quiet', 1, 2, 3, 4, 5] } });
    daikin.airco.plain = true;
    report = await read();
    expect(report).toMatchObject({ activity: 'on', modes });
    expect([report.fan, report.purifies]).toEqual([undefined, undefined]);
  });
  it('cools in summer and heats the rest of the year, unless someone chose', () => {
    const at = (day: string) => aircoMode({ aircoMode: null }, Date.parse(`${day}T12:00:00Z`));
    expect(['2026-12-23', '2027-04-30', '2027-05-01', '2027-09-30', '2027-10-01'].map(at)).toEqual(['heating', 'heating', 'cooling', 'cooling', 'heating']);
    expect(aircoMode({ aircoMode: 'cooling' }, Date.parse('2026-12-23T12:00:00Z'))).toBe('cooling');
  });
  it('sets the temperature of the heating and the water, and nothing else', async () => {
    expect((await ask('home', { target: 20.5 })).status).toBe('confirmed');
    expect((await ask('tank', { target: 50 })).status).toBe('confirmed');
    expect(daikin.writes).toEqual([
      { path: `${PUMP}/climateControlMainZone/characteristics/temperatureControl`, body: { value: 20.5, path: '/operationModes/heating/setpoints/roomTemperature' } },
      { path: `${PUMP}/domesticHotWaterTank/characteristics/temperatureControl`, body: { value: 50, path: '/operationModes/heating/setpoints/domesticHotWaterTemperature' } }
    ]);
  });
  it('never turns off the heating or the hot water', async () => {
    for (const part of ['home', 'tank'] as const) expect(await ask(part, { on: false })).toMatchObject({ status: 'failed', reason: expect.stringContaining('nooit') as string });
    expect(daikin.writes).toEqual([]);
  });
  it.each<[Part, number]>([['tank', 49], ['tank', 61], ['tank', 50.5], ['home', 15.5], ['home', 23.5], ['home', 20.2], ['tank', NaN]])('refuses %s at %s degrees', async (part, target) => {
    expect((await ask(part, { target })).status).toBe('failed');
    expect(daikin.writes).toEqual([]);
  });
  it('stays within the limits of Daikin as well as its own', async () => {
    daikin.airco.on = true;
    expect((await ask('airco', { target: 31 })).reason).toContain('16 tot 30');
    daikin.airco.mode = 'cooling';
    expect((await ask('airco', { target: 17 })).reason).toContain('18 tot 30');
    expect(daikin.writes).toEqual([]);
  });
  it('sends nothing when it cannot be done, and says why', async () => {
    expect((await ask('airco', { on: true }, 'cd-34')).reason).toContain('offline');
    expect((await ask('airco', { on: true }, 'weg')).reason).toContain('niet meer');
    expect((await ask('airco', { target: 20 })).reason).toContain('staat uit');
    daikin.water.settable = false;
    expect((await ask('tank', { target: 55 })).reason).toContain('niet wijzigen');
    daikin.up = false;
    expect((await ask('home', { target: 21 })).reason).toContain('niet bereiken');
    expect(daikin.writes).toEqual([]);
  });
  it('asks again for every command, even within the same millisecond', async () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    await onecta(daikin.options, tokens).read();
    daikin.water.settable = false;
    expect((await ask('tank', { target: 55 })).reason).toContain('niet wijzigen');
    expect(daikin.writes).toEqual([]);
  });
  it('leaves the boiler alone while the water is as hot as during the cycle against legionella', async () => {
    daikin.water.now = 61;
    expect((await ask('tank', { target: 50 })).reason).toContain('legionellacyclus');
    expect(daikin.writes).toEqual([]);
  });
  it('has nothing to send when it is already so', async () => {
    expect((await ask('home', { target: 20 })).status).toBe('confirmed');
    expect(daikin.writes).toEqual([]);
  });
});

describe('when it does not go well', () => {
  it('says so when Daikin accepts it but the device does not follow', async () => {
    daikin.onCommand = 'ignore';
    expect(await ask('home', { target: 21 })).toMatchObject({ status: 'failed', reason: expect.stringContaining('nog steeds 20 graden') as string });
    expect(daikin.writes.length).toBe(1);
  });
  it('looks what happened when the answer gets lost, and never sends twice', async () => {
    daikin.onCommand = 'lose answer';
    expect((await ask('airco', { on: true })).status).toBe('confirmed');
    expect(daikin.writes.length).toBe(1);
  });
  it('knows that nothing changed when Daikin refuses', async () => {
    daikin.onCommand = 422;
    expect(await ask('home', { target: 21 })).toMatchObject({ status: 'failed', reason: expect.stringContaining('niets veranderd') as string });
    expect(daikin.reads).toBe(1);
  });
  it('takes one command at a time', async () => {
    let go = () => {};
    const c = new OnectaControl({ device: 'x', part: 'home', link: daikin.options, tokens, log, wait: () => new Promise((r) => { go = r; }) });
    expect((await c.set({ target: 21 }, 'person'))!.status).toBe('sent');
    expect(await c.set({ target: 22 }, 'person')).toBeNull();
    go();
    await c.settled;
    expect(log.last('x')!.status).toBe('confirmed');
  });
  it('renews the login once when two commands come at the same time', async () => {
    tokens.set('onecta', { ...daikinToken(), expires: 0 });
    const set = vi.spyOn(tokens, 'set');
    await Promise.all([control('home').set({ target: 21 }, 'person'), control('tank').set({ target: 55 }, 'person')]);
    expect(set).toHaveBeenCalledTimes(1);
  });
});

describe('the daily limit of Daikin', () => {
  it('reads once an hour when little is left, so that operating still works', async () => {
    const boiler = onecta(daikin.options, tokens), real = Date.now, at = (minutes: number) => vi.spyOn(Date, 'now').mockImplementation(() => real() + minutes * 60_000);
    daikin.left = 41;
    await boiler.read();
    at(15);
    expect(problemIn(await boiler.read().catch((e: unknown) => e))).toContain('eens per uur');
    expect(daikin.reads).toBe(1);
    expect((await ask('home', { target: 21 })).status).toBe('confirmed');
    at(80);
    expect(await boiler.read()).toMatchObject({ temperature: 49 });
  });
  it('sends nothing when it could not check afterwards', async () => {
    daikin.left = 4;
    await onecta(daikin.options, tokens).read();
    expect((await ask('home', { target: 21 })).reason).toContain('bijna geen verzoeken');
    expect(daikin.writes).toEqual([]);
  });
  it('stops at once when Daikin blocks', async () => {
    daikin.blocked = true;
    expect((await ask('home', { target: 21 })).status).toBe('failed');
    expect((await ask('home', { target: 21 })).reason).toContain('bijna geen verzoeken');
  });
});

it('operates only after someone turned it on, and only from its own screen', async () => {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), dir = mkdtempSync(join(tmpdir(), 'wattf-daikin-'));
  fileTokens(join(dir, 'tokens.json')).set('onecta', daikinToken());
  const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24) };
  const running = await startMeter((home.config.devices[0]!.link as { host: string }).host, { dir, sources, boiler: daikin.options, aircos: [{ gateway: 'ab-12', name: 'Zolder' }] });
  const server = createApp(running, dir);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const put = (path: string, body: unknown, headers = {}) => fetch(`${url}/api/${path}`, { method: 'PUT', headers, body: JSON.stringify(body) });
  try {
    await running.engine.hub.poll(true);
    expect(running.engine.state()).toMatchObject({ climate: true, settings: { operateDaikin: false } });
    expect(running.engine.state().devices.find((d) => d.id === 'heating')!.control).toBeUndefined();
    expect((await put('climate', { device: 'heating', target: 21 })).status).toBe(404);
    await put('settings', { operateDaikin: true });
    expect((await put('climate', { device: 'heating', target: 21 }, { origin: 'https://elders.example' })).status).toBe(403);
    expect((await put('climate', { device: 'p1', on: false })).status).toBe(404);
    expect((await put('climate', { device: 'heating', target: 21, on: true })).status).toBe(400);
    expect(daikin.writes).toEqual([]);
    const state = await (await put('climate', { device: 'heating', target: 21 })).json() as State;
    expect(state.devices.find((d) => d.id === 'heating')!.control!.last).toMatchObject({ status: 'sent', value: 21, by: 'person' });
    expect((await put('climate', { device: 'heating', target: 22 })).status).toBe(409);
    expect(daikin.writes.length).toBe(1);
  } finally {
    server.closeAllConnections();
    server.close();
    await running.stop();
    await home.close();
  }
});
