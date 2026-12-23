import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FinishWatch } from '../server/finish.ts';
import { createApp } from '../server/app.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome, type FakeHome } from '../server/sim/devices.ts';
import { houseAt, type HouseState } from '../server/sim/house.ts';
import { ago } from '../shared/format.ts';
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
    expect(see(4, finished)).toEqual({ name: 'Vaatwasser', at: T + 3 * MIN, sure: true });
    expect(see(8, off)?.at).toBe(T + 3 * MIN);
    watch.dismiss(T + 3 * MIN);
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
  it('stays after a restart, and stays away once tapped away', () => {
    see(0, run(3));
    see(4, finished);
    watch = new FinishWatch(dir);
    expect(watch.done).not.toBeNull();
    watch.dismiss(watch.done!.at);
    watch = new FinishWatch(dir);
    expect(see(8, finished)).toBeNull();
    expect(see(200, off)).toBeNull();
  });
  it('ignores a tap on an older message', () => {
    see(0, run(3));
    see(4, off);
    watch.dismiss(T);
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
  it('is not fooled by a door that opens by itself to dry', () => {
    see(0, run(3));
    see(4, finished);
    expect(see(8, { activity: 'off', door: 'open' })).not.toBeNull();
    expect(see(60, { activity: 'off', door: 'open' })).not.toBeNull();
    expect(see(64, off)).toBeNull();
  });
  it('goes away when the door opens later, or when a new run starts', () => {
    see(0, run(3));
    see(4, finished);
    expect(see(40, { activity: 'on', door: 'open' })).toBeNull();
    see(100, run(3));
    see(104, finished);
    expect(see(108, run(100))).toBeNull();
    expect(see(208, finished)).not.toBeNull();
  });
  it('is less sure when the machine stops answering', () => {
    const silent = (minute: number) => { watch.silent({ name: 'Vaatwasser' }, T + minute * MIN); return watch.done; };
    see(0, run(30));
    expect(silent(20)).toBeNull();
    expect(silent(35)).toBeNull();
    expect(silent(41)).toEqual({ name: 'Vaatwasser', at: T + 30 * MIN, sure: false });
    // it turns out to be still busy
    expect(see(44, run(10))).toBeNull();
    expect(silent(70)?.sure).toBe(false);
    watch.dismiss(watch.done!.at);
    expect(silent(80)).toBeNull();
    expect(see(84, off)).toBeNull();
  });
  it('waits for a delayed start', () => {
    see(0, { activity: 'ready', door: 'closed', startsAt: T + 60 * MIN, minutesLeft: 60 });
    expect(see(60, run(60))).toBeNull();
    expect(see(124, off)?.at).toBe(T + 120 * MIN);
  });
  it('names the time', () => {
    expect(ago(at(14), at(15))).toBe('14:00');
    expect(ago(at(-1), at(8))).toBe('gisteren 23:00');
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
    expect((await tap({ at: finish!.at }, { origin: 'http://ergens.nl' })).status).toBe(403);
    expect((await get()).finish).not.toBeNull();
    expect(((await (await tap({ at: finish!.at })).json()) as State).finish).toBeNull();
    await running.engine.hub.poll(true);
    expect((await get()).finish).toBeNull();
    expect(existsSync(join(dir, 'finish.json'))).toBe(true);
    expect(home.requests.filter((r) => r.device === 'bosch' && r.method !== 'GET')).toEqual([]);
  });
});
