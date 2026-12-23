import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.ts';
import { linkDishwasher, startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { connectDevice, pairHomeConnect } from '../server/connect.ts';
import { loadConfig, parseConfig, type Config } from '../server/config.ts';
import { StartButton, type Cheaper } from '../server/control/button.ts';
import { DishwasherStarter, type Moment } from '../server/control/dishwasher.ts';
import { homeConnectDishwasher } from '../server/control/homeconnect.ts';
import { CommandLog } from '../server/control/log.ts';
import { homeconnect } from '../server/adapters/homeconnect.ts';
import { startWattf } from '../server/setup.ts';
import { memoryTokens } from '../server/tokens.ts';
import type { Device, StartLook, State } from '../shared/types.ts';
import { MIDNIGHT, at, market, weather } from './helpers.ts';

const MINUTE = 60_000;
const open: Server[] = [];
afterEach(() => { for (const s of open.splice(0)) { s.closeAllConnections(); s.close(); } vi.restoreAllMocks(); });

const text = async (req: IncomingMessage) => { let body = ''; for await (const part of req) body += String(part); return body; };

/** An imitated Bosch dishwasher that remembers its state, as far as the documentation describes it. */
async function machine() {
  const m = {
    state: 'Ready', door: 'Closed', allowed: true, local: false, program: 'Dishcare.Dishwasher.Program.Eco50' as string | null, longest: 86_400, seconds: 4 * 3600,
    /** A delay that someone set on the machine before, and what it does now. */
    kept: 0, delay: 0, extras: [] as string[],
    /** The programs it offers, each with its extra options. */
    offers: { Eco50: ['ExtraDry', 'HalfLoad'], Auto2: ['ExtraDry', 'HalfLoad', 'VarioSpeedPlus'], Kurz60: [], Intensiv70: ['ExtraDry'], MachineCare: [] } as Record<string, string[]>, broken: '', asked: [] as string[],
    /** How it answers a start: do it, refuse it with a status, do it without an answer, or stay silent and do nothing. */
    onStop: 'do' as 'do' | number | 'lose answer' | 'ignore', /** How many answers it says that it is still stopping. */ pumping: 0,
    onStart: 'do' as 'do' | number | 'lose answer' | 'ignore', writes: [] as { method: string; path: string; body: unknown }[], reads: 0, scopes: [] as string[], base: ''
  };
  const server = createServer((req, res) => { void (async () => {
    const path = decodeURIComponent(req.url!), body = await text(req);
    const send = (data: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data)); };
    if (path.startsWith('/security')) {
      const form = new URLSearchParams(body);
      if (form.has('scope')) m.scopes.push(form.get('scope')!);
      return send(path.includes('device_authorization') ? { device_code: 'd', user_code: 'ABCD', verification_uri: 'https://voorbeeld.test', expires_in: 300, interval: 0 } : { access_token: 'a', refresh_token: 'r', expires_in: 86_400 });
    }
    if (req.method !== 'GET') {
      m.writes.push({ method: req.method!, path, body: body ? JSON.parse(body) : null });
      if (req.method === 'DELETE') {
        if (typeof m.onStop === 'number') return send({ error: {} }, m.onStop);
        if (m.onStop !== 'ignore') m.state = m.state === 'Run' ? 'Aborting' : 'Ready';
        return m.onStop === 'do' ? res.writeHead(204).end() : req.socket.destroy();
      }
      if (typeof m.onStart === 'number') return send({ error: {} }, m.onStart);
      const options = (JSON.parse(body) as { data: { options: { key: string; value: number }[] } }).data.options;
      // a real machine falls back on the delay it still had
      if (m.onStart !== 'ignore') { m.delay = options.find((o) => o.key.endsWith('StartInRelative'))?.value ?? m.kept; m.state = m.delay ? 'DelayedStart' : 'Run'; }
      return m.onStart === 'do' ? res.writeHead(204).end() : req.socket.destroy();
    }
    m.reads++; m.asked.push(path.split('/VOORBEELD-1')[1] ?? path);
    if (path.endsWith('/status') && m.state === 'Aborting' && m.pumping-- <= 0) m.state = 'Finished';
    if (path.endsWith('/status')) return send({ data: { status: [
      { key: 'BSH.Common.Status.OperationState', value: `BSH.Common.EnumType.OperationState.${m.state}` }, { key: 'BSH.Common.Status.DoorState', value: `BSH.Common.EnumType.DoorState.${m.door}` },
      { key: 'BSH.Common.Status.RemoteControlStartAllowed', value: m.allowed }, { key: 'BSH.Common.Status.RemoteControlActive', value: true }, { key: 'BSH.Common.Status.LocalControlActive', value: m.local }
    ] } });
    if (path.endsWith('/programs/available')) return send({ data: { programs: Object.keys(m.offers).map((key) => ({ key: `Dishcare.Dishwasher.Program.${key}`, constraints: { execution: 'selectandstart' } })) } });
    if (m.broken && path.endsWith(m.broken)) return send({ error: {} }, 409);
    if (path.includes('/programs/available/')) return send({ data: { key: m.program, options: m.longest ? [{ key: 'BSH.Common.Option.StartInRelative', constraints: { min: 0, max: m.longest, stepsize: 60 } }, ...(m.offers[path.split('.').at(-1)!] ?? []).map((o) => ({ key: `Dishcare.Dishwasher.Option.${o}` }))] : [] } });
    if (path.includes('/programs/')) return m.program ? send({ data: { key: m.program, options: [{ key: 'BSH.Common.Option.RemainingProgramTime', value: m.seconds }, { key: 'BSH.Common.Option.StartInRelative', value: m.delay }, ...m.extras.map((key) => ({ key, value: true }))] } }) : send({ error: {} }, 404);
    return send({ data: { homeappliances: [{ haId: 'VOORBEELD-1', type: 'Dishwasher', connected: true }] } });
  })(); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  open.push(server);
  m.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return m;
}

const loggedIn = () => memoryTokens({ homeconnect: { access: 'a', refresh: 'r', expires: Date.now() + 86_400_000 } });

/** A starter on the imitated machine, with a clock that only moves when the test says so. */
async function setUp(moment: Moment = () => at(13)) {
  const m = await machine(), options = { clientId: 'x', appliance: 'Dishwasher', base: m.base }, tokens = loggedIn(), log = new CommandLog(null);
  const clock = { now: at(10) }, adapter = homeconnect(options, tokens);
  const starter = new DishwasherStarter({ device: 'dishwasher', machine: homeConnectDishwasher(options, tokens), log, moment, clock: () => clock.now, wait: async () => undefined });
  const look = async () => {
    await starter.seen({ id: 'dishwasher', kind: 'dishwasher', name: 'Vaatwasser', via: '', availability: 'live', simulated: false, seen: clock.now, problem: null, report: await adapter.read() } satisfies Device);
    clock.now += 4 * MINUTE;
  };
  /** Someone presses the button, after WattF has seen that it was off. */
  const press = async () => { m.allowed = false; await look(); m.allowed = true; };
  return { m, log, clock, look, press, last: () => log.last('dishwasher') };
}

describe('starting the dishwasher', () => {
  it('lets the machine wait for the cheapest moment and only calls it confirmed when the machine says so', async () => {
    const { m, look, press, last } = await setUp();
    await press(); await look();
    expect(m.writes).toEqual([]); // first some time to start it by hand
    await look();
    expect(m.writes).toEqual([{ method: 'PUT', path: '/api/homeappliances/VOORBEELD-1/programs/active', body: { data: { key: 'Dishcare.Dishwasher.Program.Eco50', options: [{ key: 'BSH.Common.Option.StartInRelative', value: 172 * 60, unit: 'seconds' }] } } }]);
    expect(last()).toMatchObject({ status: 'confirmed', by: 'rule', start: at(13) });
  });
  it('starts right away when waiting gains nothing', async () => {
    const { m, look, press, last } = await setUp(() => at(9)); // a moment that has passed means now
    m.kept = 38_695;
    await press(); await look(); await look();
    expect(m.state).toBe('Run');
    expect(m.writes[0]!.body).toEqual({ data: { key: 'Dishcare.Dishwasher.Program.Eco50', options: [{ key: 'BSH.Common.Option.StartInRelative', value: 0, unit: 'seconds' }] } });
    expect(last()!.status).toBe('confirmed');
  });
  it('does not call it confirmed when the machine starts at another moment', async () => {
    const { m, look, press, last } = await setUp(() => at(9));
    m.longest = 0; m.kept = 38_695;
    await press(); await look(); await look();
    expect(last()!.status).toBe('failed');
  });
  it('keeps the extra options that someone chose', async () => {
    const { m, look, press } = await setUp();
    m.extras = ['Dishcare.Dishwasher.Option.ExtraDry', 'Dishcare.Dishwasher.Option.Unknown'];
    await press(); await look(); await look();
    expect(m.writes[0]!.body).toMatchObject({ data: { options: [{ key: 'Dishcare.Dishwasher.Option.ExtraDry', value: true }, { value: 172 * 60 }] } });
  });
  it('uses the time that the program itself takes', async () => {
    const asked: number[] = [], { look, press } = await setUp((h) => { asked.push(h); return at(13); });
    await press(); await look(); await look();
    expect(asked.at(-1)).toBe(4);
  });
  it.each<[string, (m: Awaited<ReturnType<typeof machine>>) => void]>([
    ['the door is open', (m) => { m.door = 'Open'; }], ['the button is off', (m) => { m.allowed = false; }], ['it already runs', (m) => { m.state = 'Run'; }]
  ])('does nothing when %s', async (_name, change) => {
    const { m, look, press, last } = await setUp();
    await press(); change(m); await look(); await look(); await look();
    expect(m.writes).toEqual([]);
    expect(last()).toBeNull();
  });
  it('does nothing with a button that was already on, for example after a restart', async () => {
    const { m, look } = await setUp();
    for (let i = 0; i < 5; i++) await look();
    expect(m.writes).toEqual([]);
  });
  it('checks again right before the start', async () => {
    const { m, look, press, last } = await setUp();
    await press(); await look(); m.local = true; await look();
    expect(m.writes).toEqual([]);
    expect(last()).toMatchObject({ status: 'failed', reason: expect.stringContaining('Iemand bedient de vaatwasser') });
  });
  it('says that no program was chosen', async () => {
    const { m, look, press, last } = await setUp();
    m.program = null;
    // reading asks for a program only while it runs
    await press(); await look(); await look(); await look();
    expect(m.writes).toEqual([]);
    expect(last()!.reason).toContain('programma');
  });
  it('leaves it alone after someone cancels, until the button is pressed again', async () => {
    const { m, look, press } = await setUp();
    await press(); await look(); await look();
    m.state = 'Ready';
    for (let i = 0; i < 5; i++) await look();
    expect(m.writes).toHaveLength(1);
    await press(); await look(); await look();
    expect(m.writes).toHaveLength(2);
  });
  it('never sends a second time when the answer gets lost', async () => {
    const lost = await setUp();
    lost.m.onStart = 'lose answer';
    await lost.press(); await lost.look(); await lost.look();
    expect(lost.last()!.status).toBe('confirmed');
    const ignored = await setUp();
    ignored.m.onStart = 'ignore';
    await ignored.press();
    for (let i = 0; i < 5; i++) await ignored.look();
    expect(ignored.m.writes).toHaveLength(1);
    expect(ignored.last()).toMatchObject({ status: 'failed' });
  });
  it('says that linking again is needed when the right to start is missing', async () => {
    const { m, look, press, last } = await setUp();
    m.onStart = 403;
    await press(); await look(); await look(); await look();
    expect(m.writes).toHaveLength(1);
    expect(last()).toMatchObject({ status: 'failed' });
    expect(last()!.reason).toContain('opnieuw');
  });
  it('waits by itself when the machine cannot wait that long, without asking Bosch all the time', async () => {
    const { m, look, press, clock } = await setUp();
    m.longest = 3600;
    await press(); await look();
    const before = m.reads;
    for (let i = 0; i < 10; i++) await look();
    expect(m.writes).toEqual([]);
    expect(m.reads - before - 10).toBeLessThanOrEqual(5);
    clock.now = at(12) + MINUTE;
    await look();
    expect(m.writes).toHaveLength(1);
  });
  it('asks nothing extra while no moment is possible', async () => {
    const { m, look, press } = await setUp(() => null);
    await press(); await look();
    const before = m.reads;
    await look(); await look();
    expect(m.reads - before).toBe(2);
    expect(m.writes).toEqual([]);
  });
});

describe('the start button on the screen', () => {
  async function button(cheaper: Cheaper = () => null, hour = 10) {
    const m = await machine(), options = { clientId: 'x', appliance: 'Dishwasher', base: m.base }, log = new CommandLog(null), clock = { now: at(hour) };
    let done = () => undefined as void, stopped = 0;
    const finished = new Promise<void>((r) => { done = r; });
    const b = new StartButton({ device: 'dishwasher', machine: homeConnectDishwasher(options, loggedIn()), log, cheaper, clock: () => clock.now, wait: async () => undefined, done, stopped: () => { stopped++; } });
    const look = async () => { const seen = await b.look(); if (seen.obstacle != null) throw new Error(seen.obstacle); return { ...seen, program: seen.suggested, first: seen.programs.find((p) => p.id === seen.suggested)!, get: (name: string) => seen.programs.find((p) => p.name === name)! }; };
    return { m, b, log, clock, finished, look, stopped: () => stopped, last: () => log.last('dishwasher') };
  }
  it('stops a running program, and waits until the water is out', async () => {
    const { m, b, finished, last, stopped } = await button();
    Object.assign(m, { state: 'Run', pumping: 2 });
    expect(await b.stop(true)).toMatchObject({ action: 'stop', washing: true, by: 'person', status: 'sent' });
    await finished;
    expect(m.writes).toEqual([{ method: 'DELETE', path: '/api/homeappliances/VOORBEELD-1/programs/active', body: null }]);
    expect(m.state).toBe('Finished');
    expect(last()).toMatchObject({ action: 'stop', status: 'confirmed' });
    expect(stopped()).toBe(2);
  });
  it('takes back a start that still waits', async () => {
    const { m, b, finished, last } = await button();
    m.state = 'DelayedStart';
    await b.stop(false);
    await finished;
    expect(m.state).toBe('Ready');
    expect(last()).toMatchObject({ action: 'stop', washing: false, status: 'confirmed' });
  });
  it.each([
    ['the program began in the meantime', { state: 'Run' }, false, 'net begonnen'], ['it still waits', { state: 'DelayedStart' }, true, 'loopt nog niet'],
    ['it is done', { state: 'Finished' }, true, 'niet meer bezig'], ['it is stopping already', { state: 'Aborting', pumping: 9 }, true, 'al aan het stoppen'], ['someone stands at the machine', { state: 'Run', local: true }, true, 'Iemand bedient']
  ])('stops nothing when %s', async (_, state, washing, reason) => {
    const { m, b, last } = await button();
    Object.assign(m, state);
    await expect(b.stop(washing)).rejects.toThrow(reason);
    expect(m.writes).toEqual([]);
    expect(last()).toBeNull();
  });
  it.each([[403, 'geen recht'], [409, 'nu niet stoppen'], ['ignore', 'meldt niet']] as const)('says that a stop did not work after %s, and never repeats it', async (onStop, reason) => {
    const { m, b, finished, last, stopped } = await button();
    Object.assign(m, { state: 'Run', onStop });
    await b.stop(true);
    await finished;
    expect(m.writes).toHaveLength(1);
    expect(last()).toMatchObject({ status: 'failed', reason: expect.stringContaining(reason) });
    expect(stopped()).toBe(onStop === 'ignore' ? 1 : 0);
  });
  it('believes the machine when the answer to a stop got lost', async () => {
    const { m, b, finished, last } = await button();
    Object.assign(m, { state: 'Run', onStop: 'lose answer' });
    await b.stop(true);
    await finished;
    expect(m.writes).toHaveLength(1);
    expect(last()!.status).toBe('confirmed');
  });
  it('shows the program first and starts it only after a second tap', async () => {
    const { m, b, look, finished, last } = await button();
    m.kept = 38_695;
    const seen = await look();
    expect(seen).toMatchObject({ machine: 'Eco', first: { name: 'Auto', extras: ['Extra droog'], dry: true, exact: false, later: null } });
    expect(m.writes).toEqual([]);
    expect(await b.start(seen.program, null)).toMatchObject({ by: 'person', status: 'sent' });
    await finished;
    // zero is sent too, or the machine falls back on an older delay
    expect(m.writes.map((w) => w.body)).toEqual([{ data: { key: 'Dishcare.Dishwasher.Program.Auto2', options: [{ key: 'Dishcare.Dishwasher.Option.ExtraDry', value: true }, { key: 'BSH.Common.Option.StartInRelative', value: 0, unit: 'seconds' }] } }]);
    expect(m.state).toBe('Run');
    expect(last()!.status).toBe('confirmed');
  });
  it('offers a cheaper moment that the machine can wait for', async () => {
    const { m, b, look, finished, last } = await button(() => ({ at: at(13), gain: 0.2 }));
    const seen = await look();
    expect(seen.first.later).toEqual({ at: at(13), gain: 0.2 });
    await b.start(seen.program, at(13));
    await finished;
    expect(m).toMatchObject({ state: 'DelayedStart', delay: 3 * 3600 });
    expect(last()!.status).toBe('confirmed');
    const short = await button(() => ({ at: at(13), gain: 0.2 }));
    short.m.longest = 3600;
    expect((await short.look()).first.later).toBeNull();
  });
  it.each<[string, string, (m: Awaited<ReturnType<typeof machine>>) => void]>([
    ['the button is off', 'Druk op de vaatwasser op Start op afstand.', (m) => { m.allowed = false; }],
    ['the button is off and the door is open', 'Druk op de vaatwasser op Start op afstand en doe de deur dicht.', (m) => { m.allowed = false; m.door = 'Open'; }],
    ['the door is open', 'De deur staat nog open. Doe hem dicht.', (m) => { m.door = 'Open'; }],
    ['it is off', 'De vaatwasser staat uit. Zet hem aan.', (m) => { m.state = 'Inactive'; m.allowed = false; }],
    ['it already runs', 'De vaatwasser is al bezig.', (m) => { m.state = 'Run'; }],
    ['no program was chosen', 'Kies eerst een programma op de vaatwasser.', (m) => { m.program = null; m.offers = {}; }]
  ])('explains what to do when %s', async (_name, text, change) => {
    const { m, b, look } = await button(), { program } = await look();
    change(m);
    expect(await b.look()).toEqual({ obstacle: text });
    await b.start(program, null).catch(() => undefined);
    expect(m.writes).toEqual([]);
  });
  it('sends nothing when the program changed after someone looked, or the moment has passed', async () => {
    const { m, b, clock, look } = await button(), { program } = await look();
    clock.now = at(14);
    await expect(b.start(program, at(13))).rejects.toThrow('moment');
    m.program = 'Dishcare.Dishwasher.Program.Intensiv70';
    await expect(b.start(program, null)).rejects.toThrow('ander programma');
    expect(m.writes).toEqual([]);
  });
  it('sends one start for two taps at once', async () => {
    const { m, b, finished, look } = await button(), { program } = await look();
    const taps = await Promise.allSettled([b.start(program, null), b.start(program, null)]);
    await finished;
    expect(taps.map((t) => t.status)).toEqual(['fulfilled', 'rejected']);
    expect(m.writes).toHaveLength(1);
  });
  it('says so when Bosch refuses or does not answer, and can be used again', async () => {
    const { m, b, look } = await button(), { program } = await look();
    m.onStart = 403;
    expect(await b.start(program, null)).toMatchObject({ status: 'failed', reason: expect.stringContaining('opnieuw') });
    m.onStart = 'do';
    expect((await b.start(program, null)).status).toBe('sent');
    const gone = await button();
    for (const s of open.splice(0)) { s.closeAllConnections(); s.close(); }
    await expect(gone.b.look()).rejects.toThrow('antwoordt niet');
  });
  it('proposes Eco at night and Auto by day, and takes another one after a tap', async () => {
    for (const [hour, name] of [[6.9, 'Eco'], [7, 'Auto'], [22.9, 'Auto'], [23, 'Eco']] as const) expect((await (await button(undefined, hour)).look()).first.name).toBe(name);
    const { m, b, look, finished } = await button(), seen = await look();
    expect(seen.programs.map((p) => p.name)).toEqual(['Auto', 'Eco', 'Snel 60°', 'Intensief']);
    await b.start(seen.get('Intensief').id, null);
    await finished;
    expect(m.writes[0]!.body).toMatchObject({ data: { key: 'Dishcare.Dishwasher.Program.Intensiv70', options: [{ key: 'Dishcare.Dishwasher.Option.ExtraDry', value: true }, { value: 0 }] } });
  });
  it('never sends extra dry to a program that does not have it, and says so', async () => {
    const { m, b, look, finished } = await button(), quick = (await look()).get('Snel 60°');
    expect(quick).toMatchObject({ dry: false, extras: [] });
    await b.start(quick.id, null);
    await finished;
    expect(m.writes[0]!.body).toEqual({ data: { key: 'Dishcare.Dishwasher.Program.Kurz60', options: [{ key: 'BSH.Common.Option.StartInRelative', value: 0, unit: 'seconds' }] } });
  });
  it('keeps the extras from the machine where the program has them', async () => {
    const { m, look } = await button();
    m.extras = ['Dishcare.Dishwasher.Option.HalfLoad'];
    const seen = await look();
    expect(seen.get('Auto').extras).toEqual(['Extra droog', 'Halve belading']);
    expect(seen.get('Intensief').extras).toEqual(['Extra droog']);
  });
  it('counts with the time of each program, and offers the night with Eco', async () => {
    const hours: number[] = [], { m, b, look, finished } = await button((h) => { hours.push(h); return { at: at(26), gain: 0.3 }; }, 20);
    m.extras = ['Dishcare.Dishwasher.Option.ExtraDry'];
    const seen = await look(), eco = seen.get('Eco');
    expect(hours).toEqual([2.5, 4, 1.5, 2.75]);
    // only the program on the machine has a time of its own
    expect([eco.exact, seen.first.exact]).toEqual([true, false]);
    expect(seen).toMatchObject({ first: { name: 'Auto' }, tonight: eco.id });
    await b.start(eco.id, at(26));
    await finished;
    expect(m).toMatchObject({ state: 'DelayedStart', delay: 6 * 3600 });
    expect((await (await button(() => ({ at: at(13), gain: 0.3 }))).look()).tonight).toBeNull();
  });
  it('asks Bosch about each program only once, and does without one that fails', async () => {
    const { m, look } = await button();
    m.broken = 'Kurz60';
    expect((await look()).programs.map((p) => p.name)).toEqual(['Auto', 'Eco', 'Intensief']);
    m.broken = '';
    const before = m.asked.length;
    await look(); await look();
    // status, selected and the list each time, and once more the one that failed
    expect(m.asked.length - before).toBe(7);
    expect(m.asked.some((p) => p.endsWith('MachineCare'))).toBe(false);
  });
  it('sends nothing for a program that no screen was shown', async () => {
    const { m, b } = await button();
    await expect(b.start('iets', null)).rejects.toThrow('Kijk het nog even na');
    expect(m.writes).toEqual([]);
  });

  async function app(allowed: boolean) {
    const m = await machine(), home = await startFakeHome(() => houseAt(12, { temperature: 7, sun: 0 })), dir = mkdtempSync(join(tmpdir(), 'wattf-')), p1 = home.config.devices[0]!.link as { host: string };
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await linkDishwasher('x', dir, m.base, allowed);
    const running = await startMeter(p1.host, { dir, dishwasher: { clientId: 'x', base: m.base, button: allowed }, sources: { market: async (from, to) => ({ slots: market(from, (to - from) / 3_600_000, () => 0.1), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(MIDNIGHT, 48) } });
    await running.engine.hub.poll(true);
    const cookie = `wattf=${(running.access!.enter(running.access!.code) as { key: string }).key}`;
    const send = (method: string, url: string, body: unknown, headers: Record<string, string> = { cookie }) => new Promise<{ status: number; body: unknown }>((done) => {
      const req = Object.assign(Readable.from([JSON.stringify(body)]), { method, url, headers: { host: '192.168.1.5:4780', ...headers }, socket: { remoteAddress: '192.168.1.20' } });
      let status = 0;
      const res = { headersSent: false, setHeader() { return res; }, writeHead(s: number) { status = s; return res; }, end(text: string) { done({ status, body: JSON.parse(text) }); return res; } };
      createApp(running, '/').emit('request', req, res);
    });
    return { m, cookie, send, running: () => running.engine.state(), poll: () => running.engine.hub.poll(true), device: () => running.engine.state().devices.find((d) => d.id === 'dishwasher')!, async close() { await running.stop(); await home.close(); } };
  }
  it('works over the network, only for a device with the code', async () => {
    const { m, cookie, send, device, running, close } = await app(true);
    expect(m.scopes[0]).toContain('Dishwasher-Control');
    expect(device().control).toMatchObject({ start: true });
    expect((await send('POST', '/api/look', { device: 'dishwasher' }, {})).status).toBe(401);
    expect((await send('POST', '/api/look', { device: 'washer' })).status).toBe(404);
    const seen = await send('POST', '/api/look', { device: 'dishwasher' }), { suggested: program } = seen.body as Extract<StartLook, { obstacle: null }>, wish = { device: 'dishwasher', program, at: null };
    expect((await send('PUT', '/api/start', wish, {})).status).toBe(401);
    expect((await send('PUT', '/api/start', wish, { cookie, origin: 'http://ergens.anders' })).status).toBe(403);
    expect((await send('PUT', '/api/start', { ...wish, at: 'nu' })).status).toBe(400);
    expect(await send('PUT', '/api/start', { ...wish, program: 'iets anders' })).toMatchObject({ status: 409, body: { error: expect.stringContaining('Kijk het nog even na') } });
    expect(m.writes).toEqual([]);
    const done = await send('PUT', '/api/start', wish);
    expect(done.status).toBe(200);
    expect((done.body as State).devices.find((d) => d.id === 'dishwasher')!.control!.last).toMatchObject({ by: 'person', status: 'sent' });
    expect(m.writes).toHaveLength(1);
    // the screen sees it running without waiting for the next turn
    await vi.waitFor(() => expect(device().report.activity).toBe('running'), 8000);
    // and stops again, without calling the dishes clean
    expect((await send('PUT', '/api/stop', { device: 'dishwasher', washing: true }, {})).status).toBe(401);
    expect((await send('PUT', '/api/stop', { device: 'dishwasher', washing: true }, { cookie, origin: 'http://ergens.anders' })).status).toBe(403);
    expect((await send('PUT', '/api/stop', { device: 'dishwasher' })).status).toBe(400);
    expect((await send('PUT', '/api/stop', { device: 'dishwasher', washing: false })).status).toBe(409);
    expect(m.writes).toHaveLength(1);
    expect((await send('PUT', '/api/stop', { device: 'dishwasher', washing: true })).status).toBe(200);
    await vi.waitFor(() => expect(device().report.activity).toBe('finished'), 8000);
    expect(running().finish).toBeNull();
    await close();
  }, 25_000);
  it('stays off unless someone turned it on', async () => {
    const { m, send, device, close } = await app(false);
    expect(m.scopes[0]).not.toContain('Control');
    expect(device().control).toBeUndefined();
    expect((await send('POST', '/api/look', { device: 'dishwasher' })).status).toBe(404);
    expect((await send('PUT', '/api/start', { device: 'dishwasher', program: 'x', at: null })).status).toBe(404);
    expect((await send('PUT', '/api/stop', { device: 'dishwasher', washing: true })).status).toBe(404);
    expect(m.writes).toEqual([]);
    await close();
  });
  it('never starts by itself, also not after a press on the machine', async () => {
    const { m, poll, close } = await app(true);
    m.allowed = false; await poll(); m.allowed = true;
    for (let i = 0; i < 5; i++) await poll();
    expect(m.writes).toEqual([]);
    await close();
  });
});

it('keeps a log on disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  const command = { id: '1', device: 'dishwasher', action: 'start', start: 1, by: 'rule', at: 1, expires: 2, status: 'requested' } as const;
  const log = new CommandLog(dir);
  log.save(command);
  log.save({ ...command, status: 'sent' });
  expect(JSON.parse(readFileSync(join(dir, 'commands.json'), 'utf8'))).toEqual([{ ...command, status: 'sent' }]);
  expect(new CommandLog(dir).last('dishwasher')!.status).toBe('sent');
});

it('asks the right to start only for someone who wants that', async () => {
  const m = await machine();
  await pairHomeConnect('x', memoryTokens(), m.base);
  await pairHomeConnect('x', memoryTokens(), m.base, true);
  expect(m.scopes).toEqual(['IdentifyAppliance Dishwasher-Monitor', 'IdentifyAppliance Dishwasher-Monitor Dishwasher-Control']);
});

it.each([['', false], ['nee', false], ['ja', true]])('takes "%s" as answer to the question whether it may start', async (reply, control) => {
  const m = await machine(), real = fetch, replies = ['x', reply];
  // the question has no address of its own, so send everything for Bosch to the imitation
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => real(url.replace('https://api.home-connect.com', m.base), init));
  try {
    const dir = mkdtempSync(join(tmpdir(), 'wattf-'));
    await connectDevice('vaatwasser', async () => replies.shift() ?? '', dir);
    expect(loadConfig(dir)!.devices[0]!.link).toMatchObject({ type: 'homeconnect', control });
    expect(m.scopes[0]!.includes('Dishwasher-Control')).toBe(control);
    expect(m.writes).toEqual([]);
  } finally { vi.unstubAllGlobals(); }
});

describe('in the whole app', () => {
  const run = async (control: boolean | undefined, hour: number, price: (i: number) => number, night = false) => {
    const m = await machine(), clock = { now: at(hour) }, dir = mkdtempSync(join(tmpdir(), 'wattf-'));
    writeFileSync(join(dir, 'tokens.json'), JSON.stringify({ homeconnect: { access: 'a', refresh: 'r', expires: Date.now() + 86_400_000 } }));
    const config: Config = parseConfig({ devices: [{ id: 'dishwasher', kind: 'dishwasher', name: 'Vaatwasser', link: { type: 'homeconnect', clientId: 'x', base: m.base, control } }] });
    m.allowed = false;
    const app = await startWattf({ dir, only: config, clock: () => clock.now, awake: () => false, sources: { market: async () => ({ slots: market(MIDNIGHT, 48, price), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(MIDNIGHT, 48) } });
    app.engine.settings.update({ dishwasherNight: night });
    const look = async () => { await app.engine['hub'].poll(true); clock.now += 4 * MINUTE; };
    await look(); m.allowed = true; await look(); await look();
    await new Promise((r) => setTimeout(r, 300));
    const device = app.engine.state().devices[0]!;
    await app.stop();
    return { m, device };
  };
  it('does not operate anything by default', async () => {
    const { m, device } = await run(undefined, 18, (i) => (i < 21 ? 0.5 : 0.05));
    expect(m.writes).toEqual([]);
    expect(device.control).toBeUndefined();
  });
  it('picks the cheap hour once it is turned on', async () => {
    const { m, device } = await run(true, 12, (i) => (i < 14 ? 0.5 : 0.05));
    expect(m.writes).toHaveLength(1);
    expect(device.control!.last).toMatchObject({ start: at(14), status: 'sent' });
  });
  it('does not start at night unless someone wants that', async () => {
    expect((await run(true, 23.5, () => 0.1)).m.writes).toEqual([]);
    expect((await run(true, 23.5, () => 0.1, true)).m.writes).toHaveLength(1);
  });
});
