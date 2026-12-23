import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { webos } from '../server/adapters/webos.ts';
import { createApp } from '../server/app.ts';
import { parseConfig } from '../server/config.ts';
import { pairTv } from '../server/connect.ts';
import { CommandLog } from '../server/control/log.ts';
import { Television } from '../server/control/webos.ts';
import { startMeter } from '../server/meter.ts';
import { startWattf } from '../server/setup.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens, memoryTokens } from '../server/tokens.ts';
import { linkTvs, type Tv } from '../server/tvs.ts';
import { startTelevision } from './television.ts';

const open: { close(): void }[] = [];
afterEach(() => { for (const s of open.splice(0)) s.close(); });
const television = async () => { const tv = await startTelevision(); open.push(tv); return tv; };
const folder = () => mkdtempSync(join(tmpdir(), 'wattf-tv-'));
const keyed = (key = 'sleutel') => memoryTokens({ 'webos:127.0.0.1': { access: key, refresh: '', expires: 0 } });
type Fake = Awaited<ReturnType<typeof television>>;
const remote = (tv: Fake, tokens = keyed()) => new Television({ ...tv.address, device: 'tv-1', tokens, log: new CommandLog(null), wait: async () => undefined, answer: 300 });

describe('switching a television off', () => {
  it.each(['Active', 'Screen Off', 'Screen Saver'])('sends one command when it is %s, confirmed once it says so itself', async (state) => {
    const tv = await television();
    tv.state = state;
    expect(await remote(tv).turnOff('person')).toMatchObject({ status: 'confirmed', action: 'off', by: 'person' });
    expect([tv.offs, tv.state]).toEqual([1, 'Active Standby']);
  });
  it.each([['Active Standby', undefined], ['Suspend', undefined], ['Active', 'Request Power Off']])('sends nothing in %s, which could switch it on', async (state, processing) => {
    const tv = await television();
    Object.assign(tv, { state, processing });
    const command = await remote(tv).turnOff('person');
    expect(command.reason).toContain('stond al uit');
    expect([tv.offs, tv.state]).toEqual([0, state]);
  });
  it('sends nothing when it does not say whether it is on', async () => {
    const tv = await television();
    tv.state = 'Iets nieuws';
    expect(await remote(tv).turnOff('person')).toMatchObject({ status: 'failed' });
    expect(tv.offs).toBe(0);
  });
  it('says that it does not answer', async () => {
    const tv = await television();
    tv.close();
    expect((await remote(tv).turnOff('person'))).toMatchObject({ status: 'failed', reason: expect.stringContaining('antwoordt niet') as string });
  });
  it('believes that it is off when it leaves the network after the command', async () => {
    const tv = await television();
    tv.onOff = 'vanish';
    expect((await remote(tv).turnOff('person')).status).toBe('confirmed');
  });
  it.each([['denied', 'Koppel hem opnieuw'], ['error', '500'], ['ignore', 'meldt niet'], ['silent', 'meldt niet']] as const)('reports a failure and never sends twice: %s', async (how, reason) => {
    const tv = await television();
    tv.onOff = how;
    const command = await remote(tv).turnOff('person');
    expect(command.status).toBe('failed');
    expect(command.reason).toContain(reason);
    expect(tv.offs).toBe(1);
  });
  it('asks to link again when the key is no longer valid, and shows the question on the television only once', async () => {
    const tv = await television(), old = remote(tv, keyed('oud'));
    expect((await old.turnOff('person')).reason).toContain('Koppel hem opnieuw');
    expect((await old.turnOff('person')).reason).toContain('Koppel hem opnieuw');
    expect([tv.prompts, tv.offs]).toEqual([1, 0]);
    const reader = webos(tv.address, keyed('oud'));
    await expect(reader.read()).rejects.toThrow('koppel de tv opnieuw');
    await expect(reader.read()).rejects.toThrow('koppel de tv opnieuw');
    expect(tv.prompts).toBe(2);
  });
  it('treats two quick taps as one', async () => {
    const tv = await television(), r = remote(tv), [a, b] = await Promise.all([r.turnOff('person'), r.turnOff('person')]);
    expect(a.id).toBe(b.id);
    expect(tv.offs).toBe(1);
  });
});

describe('linking', () => {
  const talk = (...replies: string[]) => { const said: string[] = []; return { said, ask: async () => replies.shift() ?? '', say: (line: string) => { said.push(line); } }; };

  it('links two televisions, each with its own choice', async () => {
    const [one, two] = [await television(), await television()], ports = [one.port, two.port], tokens = memoryTokens();
    one.onStranger = two.onStranger = 'accept';
    // both imitated televisions are on this computer, so the name tells them apart
    const known: Tv[] = [{ host: '127.0.0.1', port: ports[0], secure: false, name: 'Tv 1', control: false }, { host: 'localhost', port: ports[1], secure: false, name: 'Tv 2', control: false }];
    const t = talk('127.0.0.1', 'Boven', 'ja', 'localhost', '', '', '');
    expect(await linkTvs(known, tokens, t)).toEqual([{ ...known[0], name: 'Boven', control: true }, known[1]]);
    expect([!!tokens.get('webos:127.0.0.1'), !!tokens.get('webos:localhost'), one.offs, two.offs]).toEqual([true, true, 0, 0]);
  });
  it('keeps what was there when it does not work, and goes on asking', async () => {
    const tv = await television(), known: Tv[] = [{ ...tv.address, name: 'Tv 1', control: true }], t = talk('8.8.8.8', '127.0.0.1', '');
    tv.onStranger = 'refuse';
    expect(await linkTvs(known, memoryTokens(), t)).toEqual(known);
    expect(t.said[0]).toContain('eigen netwerk');
    expect(t.said[1]).toContain('geen toestemming');
  });
  it('stops waiting when nobody answers on the television', async () => {
    const tv = await television();
    await expect(pairTv(tv.address, memoryTokens(), 50)).rejects.toThrow('niet op tijd');
  });
});

describe('on the screen', () => {
  const nothing = { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => [] };
  type Started = Pick<Awaited<ReturnType<typeof startWattf>>, 'engine' | 'access'>;
  /** One tap, as it would come from another device. */
  const tap = (running: Started, body: unknown, headers: Record<string, string>) => new Promise<number>((done) => {
    const req = Object.assign(Readable.from([JSON.stringify(body)]), { method: 'PUT', url: '/api/tv', headers: { host: '192.168.1.5:4780', ...headers }, socket: { remoteAddress: '192.168.1.20' } });
    const res = { headersSent: false, setHeader() { return res; }, writeHead(status: number) { done(status); return res; }, end() { return res; } };
    createApp(running, '/').emit('request', req, res);
  });
  const enter = (running: Started) => ({ cookie: `wattf=${(running.access!.enter(running.access!.code) as { key: string }).key}` });

  async function app(control?: boolean) {
    const tv = await television(), dir = folder();
    fileTokens(join(dir, 'tokens.json')).set('webos:127.0.0.1', keyed().get('webos:127.0.0.1')!);
    const only = parseConfig({ devices: [{ id: 'tv-1', kind: 'tv', name: 'Tv', link: { type: 'webos', ...tv.address, control } }] });
    const running = await startWattf({ dir, only, sources: nothing, awake: () => false });
    open.push({ close: () => void running.stop() });
    await running.engine.hub.poll(true);
    return { tv, running, cookie: enter(running), device: () => running.engine.state().devices[0]! };
  }

  it('switches off what someone taps, only from a device with the code and from the own screen', async () => {
    const { tv, running, cookie, device } = await app(true), wish = { device: 'tv-1' };
    expect(device().report.activity).toBe('on');
    expect(await tap(running, wish, {})).toBe(401);
    expect(await tap(running, wish, { ...cookie, origin: 'http://ergens.anders' })).toBe(403);
    expect(await tap(running, { ...wish, on: true }, cookie)).toBe(400);
    expect(await tap(running, { device: 'tv-9' }, cookie)).toBe(404);
    expect(tv.offs).toBe(0);
    expect(await tap(running, wish, cookie)).toBe(200);
    expect(device()).toMatchObject({ report: { activity: 'standby' }, control: { last: { status: 'confirmed', by: 'person' } } });
    expect(tv.offs).toBe(1);
  });
  it('only looks unless someone turned it on', async () => {
    const { tv, running, cookie, device } = await app();
    expect(device().control).toBeUndefined();
    expect(await tap(running, { device: 'tv-1' }, cookie)).toBe(404);
    expect(tv.offs).toBe(0);
  });
  it('runs beside the meter with two televisions, and switches off only the one that was tapped', async () => {
    const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), [one, two] = [await television(), await television()], dir = folder();
    const tokens = fileTokens(join(dir, 'tokens.json'));
    for (const host of ['127.0.0.1', 'localhost']) tokens.set(`webos:${host}`, keyed().get('webos:127.0.0.1')!);
    const tvs: Tv[] = [{ ...one.address, name: 'Beneden', control: true }, { ...two.address, host: 'localhost', name: 'Boven', control: true }];
    const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources: nothing, tvs });
    try {
      await running.engine.hub.poll(true);
      expect(await tap(running, { device: 'tv-2' }, enter(running))).toBe(200);
      expect(running.engine.state().devices.filter((d) => d.kind === 'tv').map((d) => [d.name, d.report.activity])).toEqual([['Beneden', 'on'], ['Boven', 'standby']]);
      expect([one.offs, two.offs]).toEqual([0, 1]);
    } finally { await running.stop(); await home.close(); }
  });
  it('works in the imagined household, where only the imagined television goes off', async () => {
    const running = await startWattf({ dir: folder(), sources: nothing }), { engine, fake } = running;
    try {
      engine.show('gewoon', 21);
      await engine.hub.poll(true);
      const activity = () => engine.state().devices.filter((d) => d.kind === 'tv').map((d) => d.report.activity);
      expect(activity()).toEqual(['on', 'standby']);
      expect(await engine.turnOff('tv-1')).toBe(true);
      expect(activity()).toEqual(['off', 'standby']);
      expect(await engine.turnOff('tv-2')).toBe(true);
      expect(activity()).toEqual(['off', 'standby']);
      expect(await engine.turnOff('tv-3')).toBe(false);
      expect(fake!.requests.filter((r) => r.path.includes('turnOff'))).toEqual([]);
    } finally { await running.stop(); }
  });
});
