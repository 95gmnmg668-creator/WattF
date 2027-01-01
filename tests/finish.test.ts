import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FinishWatch } from '../server/finish.ts';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome, type FakeHome } from '../server/sim/devices.ts';
import { houseAt, type HouseState } from '../server/sim/house.ts';
import { moodOf } from '../shared/dishes.ts';
import { ago, lasting } from '../shared/format.ts';
import type { Report, State } from '../shared/types.ts';
import { fileTokens } from '../server/tokens.ts';
import { HOUR } from '../shared/time.ts';
import { at, market, weather } from './helpers.ts';

const MIN = 60_000, T = at(14);
let dir: string, watch: FinishWatch;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'wattf-klaar-')); watch = new FinishWatch(dir); });
const see = (minute: number, report: Report) => { watch.seen({ name: 'Vaatwasser', report }, T + minute * MIN); return watch.done; };
const run = (left: number): Report => ({ activity: 'running', door: 'closed', minutesLeft: left });
const off: Report = { activity: 'off', door: 'closed' }, finished: Report = { activity: 'finished', door: 'closed' };

describe('the dishwasher is done', () => {
  it('says so when the machine reports it, and once', () => {
    expect(see(0, run(3))).toBeNull();
    expect(see(4, finished)).toEqual({ name: 'Vaatwasser', at: T + 3 * MIN, sure: true, seen: false, told: false });
    expect(see(8, off)?.at).toBe(T + 3 * MIN);
    watch.emptied(T + 3 * MIN);
    expect(watch.done).toBeNull();
    expect(see(12, off)).toBeNull();
  });
  it('says so when the machine switched off between two looks', () => {
    see(0, run(2));
    expect(see(4, off)?.at).toBe(T + 2 * MIN);
  });
  it('says so when the screen opens long after the end', () => {
    see(0, run(90));
    watch = new FinishWatch(dir);
    expect(see(300, off)?.at).toBe(T + 90 * MIN);
  });
  it('says so when the run itself was never seen', () => {
    expect(see(0, finished)?.at).toBe(T);
  });
  it('knows how much is left of a run that it saw begin', () => {
    const left = (minute: number, minutes?: number) => watch.partLeft(minutes, T + minute * MIN);
    see(0, off);
    see(4, run(100));
    expect(left(4, 100)).toBe(1);
    watch = new FinishWatch(dir);
    see(54, run(50));
    expect(left(54, 50)).toBe(0.5);
    // it takes longer than the machine first said
    see(64, run(60));
    expect(left(64, 60)).toBe(0.5);
    expect(left(64)).toBeNull();
    see(124, off);
    // while WattF was away another run began
    watch = new FinishWatch(dir);
    see(900, run(30));
    expect(left(900, 30)).toBeNull();
  });
  it('does not take the wait before a delayed start for a part of the run', () => {
    see(0, { activity: 'ready', door: 'closed', startsAt: T + 60 * MIN, minutesLeft: 60 });
    see(60, { activity: 'ready', door: 'closed', startsAt: T + 61 * MIN, minutesLeft: 60 });
    see(64, run(58));
    expect(watch.partLeft(58, T + 64 * MIN)).toBe(1);
  });
  it('stays after a restart, and stays away once tapped away', () => {
    see(0, run(3));
    see(4, finished);
    watch = new FinishWatch(dir);
    expect(watch.done).not.toBeNull();
    watch.emptied(watch.done!.at);
    watch = new FinishWatch(dir);
    expect(see(8, finished)).toBeNull();
    expect(see(200, off)).toBeNull();
  });
  it('ignores a tap on an older message', () => {
    see(0, run(3));
    see(4, off);
    watch.emptied(T);
    expect(watch.done).not.toBeNull();
  });
  it('is quiet when someone stops the program, and after a day', () => {
    see(0, run(90));
    expect(see(4, off)).toBeNull();
    see(8, run(90));
    expect(see(30 * 60, off)).toBeNull();
  });
  it('is quiet about a machine that is just on or off', () => {
    expect(see(0, off)).toBeNull();
    expect(see(4, { activity: 'on', door: 'open' })).toBeNull();
    expect(see(8, off)).toBeNull();
  });
  it('keeps waiting through a state it does not know', () => {
    see(0, run(3));
    expect(see(4, { activity: 'unknown' })).toBeNull();
    expect(see(8, off)).not.toBeNull();
  });
  it('stays until the dishes are out, whatever the door does', () => {
    see(0, run(3));
    see(4, finished);
    watch.know(T + 3 * MIN);
    expect(watch.done).toMatchObject({ seen: true });
    for (const [minute, door] of [[8, 'open'], [60, 'closed'], [64, 'open'], [5000, 'closed']] as const) expect(see(minute, { activity: 'off', door })).toMatchObject({ seen: true, at: T + 3 * MIN });
    watch = new FinishWatch(dir);
    expect(watch.done?.seen).toBe(true);
    watch.emptied(T);
    expect(watch.done).not.toBeNull();
    watch.emptied(T + 3 * MIN);
    expect(watch.done).toBeNull();
  });
  it('goes away when a new run starts', () => {
    see(0, run(3));
    see(4, finished);
    expect(see(108, run(100))).toBeNull();
    expect(see(208, finished)).toMatchObject({ seen: false });
  });
  it('believes someone who says that it is still full, but not while it runs', () => {
    see(0, { activity: 'on', door: 'open' });
    watch.full('Vaatwasser', T);
    expect(see(4, off)).toEqual({ name: 'Vaatwasser', at: T, sure: true, seen: true, told: true });
    see(8, run(60));
    watch.full('Vaatwasser', T + 9 * MIN);
    expect(watch.done).toBeNull();
  });
  it('reads what an older version kept', () => {
    writeFileSync(join(dir, 'finish.json'), JSON.stringify({ run: null, done: { name: 'Vaatwasser', at: T, sure: true }, told: false, door: 'open' }));
    expect(new FinishWatch(dir).done).toMatchObject({ at: T, seen: false });
  });
  it('is less sure when the machine stops answering', () => {
    const silent = (minute: number) => { watch.silent({ name: 'Vaatwasser' }, T + minute * MIN); return watch.done; };
    see(0, run(30));
    expect(silent(20)).toBeNull();
    expect(silent(35)).toBeNull();
    expect(silent(41)).toEqual({ name: 'Vaatwasser', at: T + 30 * MIN, sure: false, seen: false, told: false });
    // it turns out to be still busy
    expect(see(44, run(10))).toBeNull();
    expect(silent(70)?.sure).toBe(false);
    watch.emptied(watch.done!.at);
    expect(silent(80)).toBeNull();
    expect(see(84, off)).toBeNull();
  });
  it('waits for a delayed start', () => {
    see(0, { activity: 'ready', door: 'closed', startsAt: T + 60 * MIN, minutesLeft: 60 });
    expect(see(60, run(60))).toBeNull();
    expect(see(124, off)?.at).toBe(T + 120 * MIN);
  });
  it('looks angrier the longer it waits, but not at night', () => {
    expect([0, 0.9, 1, 1.9, 2, 3.9, 4, 8].map((h) => moodOf(T, T + h * HOUR))).toEqual(['blij', 'blij', 'neutraal', 'neutraal', 'boos', 'boos', 'woest', 'woest']);
    // done at night: it starts to count at seven
    expect([26, 31, 31.9, 32, 33, 35].map((h) => moodOf(at(25), at(h)))).toEqual(['blij', 'blij', 'blij', 'neutraal', 'boos', 'woest']);
    // two hours in the evening, calm at night, and on from there in the morning
    expect([22.9, 23, 30, 31].map((h) => moodOf(at(20.5), at(h)))).toEqual(['boos', 'neutraal', 'neutraal', 'boos']);
    expect(moodOf(at(14), at(31))).toBe('woest');
    expect(moodOf(T - 40 * 24 * HOUR, T)).toBe('woest');
  });
  it('names the time', () => {
    expect(ago(at(14), at(15))).toBe('14:00');
    expect(ago(at(-1), at(8))).toBe('gisteren 23:00');
    expect([1, 59, 60, 47 * 60, 48 * 60].map((m) => lasting(m * MIN))).toEqual(['1 minuut', '59 minuten', '1 uur', '47 uur', '2 dagen']);
  });
});

describe('from the machine to the screen', () => {
  let home: FakeHome, dishwasher: HouseState['dishwasher'], close: (() => Promise<void>)[] = [];
  beforeEach(async () => { dishwasher = 'Run'; close = []; home = await startFakeHome(() => ({ ...houseAt(20, { temperature: 7, sun: 0 }), dishwasher })); });
  afterEach(async () => { vi.restoreAllMocks(); for (const c of close.reverse()) await c(); await home.close(); });

  it('shows it, and a tap removes it for every screen without telling the machine anything', async () => {
    const link = home.config.devices.find((d) => d.kind === 'dishwasher')!.link as { base: string }, p1 = home.config.devices.find((d) => d.id === 'p1')!.link as { host: string };
    fileTokens(join(dir, 'tokens.json')).set('homeconnect', home.tokens.get('homeconnect')!);
    const running = await startMeter(p1.host, { dir, dishwasher: { clientId: 'voorbeeld', base: link.base }, sources: {
      market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(at(0), 48)
    } });
    close.push(() => running.stop());
    const server = createApp(running, dir).listen(0, '127.0.0.1');
    close.push(() => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }));
    await new Promise((r) => server.once('listening', r));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`, get = async () => (await fetch(`${base}/api/state`)).json() as Promise<State>;
    const tap = (body: unknown, headers = {}) => fetch(`${base}/api/finish`, { method: 'PUT', body: JSON.stringify(body), headers });
    await running.engine.hub.poll(true);
    expect((await get()).finish).toBeNull();
    dishwasher = 'Finished';
    await running.engine.hub.poll(true);
    const { finish } = await get();
    expect(finish).toMatchObject({ name: 'Vaatwasser', sure: true });
    expect((await tap({ at: 'nu' })).status).toBe(400);
    expect((await tap({ at: finish!.at, action: 'emptied' }, { origin: 'http://ergens.nl' })).status).toBe(403);
    expect((await get()).finish).not.toBeNull();
    expect(((await (await tap({ at: finish!.at, action: 'seen' })).json()) as State).finish).toMatchObject({ seen: true });
    expect(((await (await tap({ at: finish!.at, action: 'emptied' })).json()) as State).finish).toBeNull();
    await running.engine.hub.poll(true);
    expect((await get()).finish).toBeNull();
    expect(((await (await tap({ action: 'full' })).json()) as State).finish).toMatchObject({ name: 'Vaatwasser', told: true });
    expect(existsSync(join(dir, 'finish.json'))).toBe(true);
    expect(home.requests.filter((r) => r.device === 'bosch' && r.method !== 'GET')).toEqual([]);
  });
});
