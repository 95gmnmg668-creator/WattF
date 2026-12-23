import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectDevice, pairHomeConnect } from '../server/connect.ts';
import { loadConfig, parseConfig, type Config } from '../server/config.ts';
import { DishwasherStarter, type Moment } from '../server/control/dishwasher.ts';
import { homeConnectDishwasher } from '../server/control/homeconnect.ts';
import { CommandLog } from '../server/control/log.ts';
import { homeconnect } from '../server/adapters/homeconnect.ts';
import { startWattf } from '../server/setup.ts';
import { memoryTokens } from '../server/tokens.ts';
import type { Device } from '../shared/types.ts';
import { MIDNIGHT, at, market, weather } from './helpers.ts';

const MINUTE = 60_000;
const open: Server[] = [];
afterEach(() => { for (const s of open.splice(0)) { s.closeAllConnections(); s.close(); } });

const text = async (req: IncomingMessage) => { let body = ''; for await (const part of req) body += String(part); return body; };

/** An imitated Bosch dishwasher that remembers its state, as far as the documentation describes it. */
async function machine() {
  const m = {
    state: 'Ready', door: 'Closed', allowed: true, local: false, program: 'Dishcare.Dishwasher.Program.Eco50' as string | null, longest: 86_400, seconds: 4 * 3600,
    /** A delay that someone set on the machine before, and what it does now. */
    kept: 0, delay: 0, extras: [] as string[],
    /** How it answers a start: do it, refuse it with a status, do it without an answer, or stay silent and do nothing. */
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
      if (typeof m.onStart === 'number') return send({ error: {} }, m.onStart);
      const options = (JSON.parse(body) as { data: { options: { key: string; value: number }[] } }).data.options;
      // a real machine falls back on the delay it still had
      if (m.onStart !== 'ignore') { m.delay = options.find((o) => o.key.endsWith('StartInRelative'))?.value ?? m.kept; m.state = m.delay ? 'DelayedStart' : 'Run'; }
      return m.onStart === 'do' ? res.writeHead(204).end() : req.socket.destroy();
    }
    m.reads++;
    if (path.endsWith('/status')) return send({ data: { status: [
      { key: 'BSH.Common.Status.OperationState', value: `BSH.Common.EnumType.OperationState.${m.state}` }, { key: 'BSH.Common.Status.DoorState', value: `BSH.Common.EnumType.DoorState.${m.door}` },
      { key: 'BSH.Common.Status.RemoteControlStartAllowed', value: m.allowed }, { key: 'BSH.Common.Status.RemoteControlActive', value: true }, { key: 'BSH.Common.Status.LocalControlActive', value: m.local }
    ] } });
    if (path.includes('/programs/available/')) return send({ data: { key: m.program, options: m.longest ? [{ key: 'BSH.Common.Option.StartInRelative', constraints: { min: 0, max: m.longest, stepsize: 60 } }, { key: 'Dishcare.Dishwasher.Option.ExtraDry' }] : [] } });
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
    expect(last()).toMatchObject({ status: 'failed', reason: 'Iemand bedient de vaatwasser' });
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
