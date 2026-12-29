import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { HeatingRunner } from '../server/control/heating.ts';
import { CommandLog } from '../server/control/log.ts';
import { OnectaControl } from '../server/control/onecta.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens, memoryTokens } from '../server/tokens.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { HeatingShift, State } from '../shared/types.ts';
import { daikinToken, startDaikin } from './daikin.ts';
import { market, weather } from './helpers.ts';

const MINUTE = 60_000, PATH = '/operationModes/heating/setpoints/roomTemperature';

describe('shifting the heating after a yes', () => {
  let daikin: Awaited<ReturnType<typeof startDaikin>>, now: number, allowed: boolean, dir: string, over: HeatingShift[], log: CommandLog, meanwhile: (() => void) | null, start: number;
  beforeEach(async () => { daikin = await startDaikin(); daikin.left = 190; now = start = Date.now(); allowed = true; dir = mkdtempSync(join(tmpdir(), 'wattf-')); over = []; log = new CommandLog(dir); meanwhile = null; });
  afterEach(() => daikin.close());
  const runner = () => {
    const own = new OnectaControl({ device: 'heating', part: 'home', link: daikin.options, tokens: memoryTokens({ onecta: daikinToken() }), log, wait: async () => {} });
    const control = { set: own.set.bind(own), look: async () => { const seen = await own.look(); meanwhile?.(); meanwhile = null; return seen; }, left: () => own.left(), get busy() { return own.busy; }, get settled() { return own.settled; } };
    const heater = new HeatingRunner({ dir, control, log, allowed: () => allowed, clock: () => now, done: (s) => over.push(s) });
    /** Until this many hours after the start, with the ordinary reading in between. */
    return { heater, async until(hours: number, reads = true) { while (now < start + hours * HOUR - 1) { now += MINUTE; if (reads && Math.round((now - start) / MINUTE) % 15 === 0) heater.seen(daikin.up ? daikin.home : undefined); await heater.tick(); await control.settled; } } };
  };
  /** Warmer from 1 to 3, cooler from 5 to 8. */
  const tip = (patch: object = {}) => ({ id: 'a', target: 20, warm: { start: start + HOUR, end: start + 3 * HOUR }, rest: { start: start + 5 * HOUR, end: start + 8 * HOUR }, usual: 1, cost: 0.7, gain: 0.3, price: 0.3, ...patch });
  const sent = () => daikin.writes.map((w) => w.body.value);

  it('does exactly what was agreed, and goes back after each part', async () => {
    const { heater, until } = runner();
    expect(heater.plan(tip())).toBe(true);
    await until(0.9);
    expect([sent(), daikin.reads]).toEqual([[], 0]);
    await until(1.1);
    expect(daikin.writes.map((w) => w.body)).toEqual([{ value: 20.5, path: PATH }]);
    expect(heater.plan(tip({ id: 'b' }))).toBe(false);
    await until(4);
    expect(daikin.home).toBe(20);
    await until(6);
    expect(daikin.home).toBe(19.5);
    await until(12);
    expect(sent()).toEqual([20.5, 20, 19.5, 20]);
    expect([heater.current, over.map((s) => s.outcome)]).toEqual([null, ['done']]);
    expect(daikin.reads + daikin.writes.length).toBeLessThanOrEqual(25);
  });
  it('goes from warmer to cooler at once when nothing is in between', async () => {
    const { heater, until } = runner();
    heater.plan(tip({ rest: { start: start + 3 * HOUR, end: start + 5 * HOUR } }));
    await until(6);
    expect(sent()).toEqual([20.5, 19.5, 20]);
    expect(over[0]!.outcome).toBe('done');
  });
  it('forgets it when someone calls it off before it began', async () => {
    const { heater, until } = runner();
    heater.plan(tip());
    heater.cancel('b');
    expect(heater.current).not.toBeNull();
    heater.cancel('a');
    await until(9);
    expect([sent(), heater.current]).toEqual([[], null]);
  });
  it('goes back when someone calls it off halfway', async () => {
    const { heater, until } = runner();
    heater.plan(tip());
    await until(2);
    heater.cancel('a');
    expect(heater.current!.state).toBe('ending');
    await until(9);
    expect([sent(), heater.current, over[0]!.outcome]).toEqual([[20.5, 20], null, 'stopped']);
  });
  it('sends nothing when someone calls it off while WattF looks', async () => {
    const { heater, until } = runner();
    heater.plan(tip());
    meanwhile = () => heater.cancel('a');
    await until(9);
    expect([sent(), heater.current]).toEqual([[], null]);
  });
  it.each([['before it began', 0.5, 21, 0], ['during the warmer hours', 2, 22, 1], ['back during the warmer hours', 2, 20, 1], ['in between', 4, 21, 2], ['during the cooler hours', 6, 21, 3]])('leaves the thermostat alone when someone turns it %s', async (_, hour, value, count) => {
    const { heater, until } = runner();
    heater.plan(tip());
    await until(hour);
    daikin.home = value;
    await until(12);
    expect([daikin.home, sent().length]).toEqual([value, count]);
    expect(heater.current).toMatchObject({ state: 'ended', outcome: 'stopped', reason: expect.stringContaining('anders') as string });
  });
  it('sees that too when nothing is read in between', async () => {
    const { heater, until } = runner();
    heater.plan(tip());
    await until(2, false);
    daikin.home = 22;
    await until(12, false);
    expect([daikin.home, sent().length]).toEqual([22, 1]);
  });
  it('does not overrule someone who turns it right before the command', async () => {
    const { heater, until } = runner();
    heater.plan(tip());
    meanwhile = () => { daikin.home = 21; };
    await until(9);
    expect([daikin.home, sent()]).toEqual([21, []]);
  });
  it('waits a little for a schedule that changes the thermostat at the same time', async () => {
    const { heater, until } = runner();
    daikin.home = 18;
    heater.plan(tip());
    await until(1.05);
    expect(sent()).toEqual([]);
    daikin.home = 20;
    await until(2);
    expect(sent()).toEqual([20.5]);
  });
  it('sets it back first thing after WattF was off', async () => {
    const first = runner();
    first.heater.plan(tip({ rest: null }));
    await first.until(2);
    now = start + 7 * HOUR;
    const second = runner();
    await second.until(7.1);
    expect([sent(), second.heater.current, over[0]!.outcome]).toEqual([[20.5, 20], null, 'done']);
  });
  it('goes on after a restart halfway, without asking Daikin twice', async () => {
    const first = runner();
    first.heater.plan(tip());
    await first.until(2);
    const second = runner();
    await second.until(12);
    expect(sent()).toEqual([20.5, 20, 19.5, 20]);
  });
  it('sets it back once the connection returns', async () => {
    const { heater, until } = runner();
    heater.plan(tip({ rest: null }));
    await until(2);
    daikin.up = false;
    await until(4);
    expect([sent(), heater.current]).toMatchObject([[20.5], { state: 'ending', stuck: true }]);
    daikin.up = true;
    await until(4.6);
    expect([daikin.home, heater.current]).toEqual([20, null]);
  });
  it('begins late when the connection returns in time, and otherwise says so', async () => {
    const { heater, until } = runner();
    heater.plan(tip());
    daikin.up = false;
    await until(1.5);
    daikin.up = true;
    await until(2.2);
    expect(sent()).toEqual([20.5]);
    daikin.up = false;
    await until(8.5);
    daikin.up = true;
    await until(9.5);
    expect(daikin.home).toBe(20);
    expect(heater.current).toMatchObject({ state: 'ended', outcome: 'missed', reason: expect.stringContaining('bereikbaar') as string });
  });
  it('does not ask for the shift again when Daikin does not confirm it, but undoes it when it arrives later', async () => {
    const { heater, until } = runner();
    daikin.onCommand = 'ignore';
    heater.plan(tip({ rest: null }));
    await until(2);
    expect(sent()).toEqual([20.5]);
    daikin.home = 20.5;
    daikin.onCommand = 'do';
    await until(4);
    expect([sent(), daikin.home, over[0]!.outcome]).toEqual([[20.5, 20], 20, 'done']);
  });
  it('ends without a command when a shift never arrived', async () => {
    const { heater, until } = runner();
    daikin.onCommand = 'ignore';
    heater.plan(tip({ rest: null }));
    await until(4);
    expect([sent(), heater.current]).toMatchObject([[20.5], { state: 'ended', outcome: 'missed', reason: expect.stringContaining('bevestigde') as string }]);
  });
  it('follows a command whose answer was lost', async () => {
    const { heater, until } = runner();
    daikin.onCommand = 'lose answer';
    heater.plan(tip());
    await until(12);
    expect([sent(), over[0]!.outcome]).toEqual([[20.5, 20, 19.5, 20], 'done']);
  });
  it('keeps trying to set it back, not too often', async () => {
    const { heater, until } = runner();
    heater.plan(tip({ rest: null }));
    await until(2.9);
    daikin.onCommand = 'ignore';
    await until(5);
    expect(heater.current).toMatchObject({ state: 'ending', stuck: true });
    expect(sent().length).toBeLessThanOrEqual(7);
    daikin.onCommand = 'do';
    await until(6);
    expect([daikin.home, heater.current]).toEqual([20, null]);
  });
  it('sends nothing with operating off, also not to undo, and does as soon as it is on again', async () => {
    const { heater, until } = runner();
    heater.plan(tip());
    await until(2);
    allowed = false;
    await until(9);
    expect([sent(), heater.current!.held]).toEqual([[20.5], 20.5]);
    allowed = true;
    await until(9.1);
    expect(daikin.home).toBe(20);
  });
  it('notices with operating off that someone put it back', async () => {
    const { heater, until } = runner();
    heater.plan(tip());
    await until(2);
    allowed = false;
    daikin.home = 20;
    await until(2.6);
    expect([heater.current!.state, sent().length]).toEqual(['ended', 1]);
  });
  it.each([['with operating off', () => { allowed = false; }, 'uit'], ['with too few requests left', () => { daikin.left = 20; }, 'verzoeken']])('does not begin %s', async (_, change, reason) => {
    const { heater, until } = runner();
    heater.plan(tip());
    change();
    await until(2);
    expect([sent(), heater.current]).toMatchObject([[], { state: 'ended', outcome: 'missed', reason: expect.stringContaining(reason) as string }]);
  });
  it('tries again when Daikin refuses, as long as it is worth it', async () => {
    const { heater, until } = runner();
    daikin.onCommand = 400;
    heater.plan(tip());
    await until(1.3);
    expect(daikin.home).toBe(20);
    daikin.onCommand = 'do';
    await until(2);
    expect(daikin.home).toBe(20.5);
  });
});

it('goes from the question on the screen to the thermostat, and only with a yes', async () => {
  const daikin = await startDaikin(), evening = startOfDay(Date.now(), 1) + 20 * HOUR, dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  let clock = evening;
  const home = await startFakeHome(() => houseAt(20, { temperature: 4, sun: 0 }));
  fileTokens(join(dir, 'tokens.json')).set('onecta', daikinToken());
  const first = startOfDay(evening, -14), dear = (i: number) => { const h = (first + i * HOUR - startOfDay(evening, 1)) / HOUR; return h >= 7 && h < 12 ? 0.7 : 0.05; };
  const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, dear), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(first, 17 * 24) };
  const running = await startMeter((home.config.devices[0]!.link as { host: string }).host, { dir, sources, clock: () => clock, boiler: { ...daikin.options, litres: 300 } });
  const server = createApp(running, dir);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const put = async (path: string, body: unknown) => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/${path}`, { method: 'PUT', body: JSON.stringify(body) })).json() as Promise<State>, { engine } = running;
  try {
    await engine.hub.poll(true);
    const off = engine.state().heating!;
    expect(off).toMatchObject({ asks: false, off: true, answer: null });
    // with operating off a yes changes nothing
    expect((await put('heating', { id: off.id, yes: true })).shift).toBeNull();
    const { heating } = await put('settings', { operateDaikin: true });
    expect(heating).toMatchObject({ asks: true, answer: null, target: 20 });
    expect((await put('heating', { id: 'oud', yes: true })).shift).toBeNull();
    // calling it off is not a no: the question is there again
    await put('heating', { id: heating!.id, yes: true });
    expect(await put('heating', { id: heating!.id, yes: false })).toMatchObject({ heating: { id: heating!.id, asks: true, answer: null }, shift: null });
    expect(await put('heating', { id: heating!.id, yes: true })).toMatchObject({ heating: { id: heating!.id, answer: 'yes' }, shift: { state: 'agreed' } });
    expect(daikin.writes).toEqual([]);
    clock = (heating!.warm ?? heating!.rest)!.start;
    await engine.heater!.tick();
    expect(daikin.writes.map((w) => w.body.value)).toEqual([heating!.warm ? 20.5 : 19.5]);
    // changing your mind halfway: it goes back first, and only then there can be a new question
    expect(await put('heating', { id: heating!.id, yes: false })).toMatchObject({ heating: null });
    await engine.heater!.tick();
    await engine.climate.get('heating')!.settled;
    await engine.heater!.tick();
    expect(daikin.home).toBe(20);
    await engine.hub.poll(true);
    const again = engine.state().heating!;
    expect(engine.state().shift).toBeNull();
    expect(again).toMatchObject({ asks: true, answer: null, target: 20 });
    // a no does keep it away
    expect(await put('heating', { id: again.id, yes: false })).toMatchObject({ heating: null, shift: null });
    expect(engine.state().heating).toBeNull();
  } finally {
    server.closeAllConnections();
    server.close();
    await running.stop();
    await daikin.close();
    await home.close();
  }
}, 180_000);
