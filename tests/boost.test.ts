import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.ts';
import { BoostRunner } from '../server/control/boost.ts';
import { CommandLog } from '../server/control/log.ts';
import { OnectaControl } from '../server/control/onecta.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens, memoryTokens } from '../server/tokens.ts';
import { aimAt, boostOptions, boostQuestion, type BoostInput } from '../shared/boost.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { Boost, State } from '../shared/types.ts';
import { daikinToken, startDaikin } from './daikin.ts';
import { at, market, slots, weather } from './helpers.ts';

const MINUTE = 60_000, SET = '/operationModes/heating/setpoints/domesticHotWaterTemperature';
/** Cheap until six in the morning, then dear. */
const NIGHT = slots(Array.from({ length: 48 }, (_, h) => (h < 30 ? 0.2 : h < 34 ? 0.75 : 0.45)));
const input = (patch: Partial<BoostInput> = {}): BoostInput => ({ water: { temperature: 45, target: 50, litres: 300 }, now: at(20), prices: NIGHT, forecast: () => ({ use: 0.4, sun: 0 }), outside: () => 7, ...patch });

describe('what a boost does to the bill', () => {
  it('asks in the evening when the morning is dear and the night is cheap', () => {
    const question = boostQuestion(boostOptions(input()), at(20), weather(at(0), 48, () => ({ temperature: 1, cover: 1, wind: 4 })))!;
    expect(question.gain).toBeGreaterThanOrEqual(0.1);
    expect(question.at).toBeGreaterThan(at(21));
    expect(question.at).toBeLessThan(at(30));
    expect(question.why).toBe('Morgenochtend wordt het koud, bewolkt en windstil.');
  });
  it('lets the price decide, whatever the weather is', () => {
    const cold = weather(at(0), 48, () => ({ temperature: 1, cover: 1, wind: 4 }));
    expect(boostQuestion(boostOptions(input({ prices: slots(Array.from({ length: 48 }, () => 0.3)) })), at(20), cold)).toBeNull();
    expect(boostQuestion(boostOptions(input()), at(20), weather(at(0), 48, () => ({ temperature: 12, cover: 0, wind: 30 })))!.why).toBe('');
  });
  it('asks nothing by day, and nothing while the prices of tomorrow are unknown', () => {
    expect(boostQuestion(boostOptions(input({ now: at(15) })), at(15), [])).toBeNull();
    expect(boostQuestion(boostOptions(input({ prices: NIGHT.map((p, i) => ({ ...p, known: i < 24 })) })), at(20), [])).toBeNull();
  });
  it('gains less when the night is cold', () => {
    const best = (outside: number) => Math.max(...boostOptions(input({ outside: () => outside })).map((o) => o.gain));
    expect(best(-5)).toBeLessThan(best(12));
  });
  it('goes no further in the cold than the heat pump does alone', () => {
    expect([aimAt(-3, 45), aimAt(-3, 52), aimAt(9, 45)]).toEqual([50, 52, 55]);
  });
  it('says when the water is still too warm to begin, and never asks for that', () => {
    const hot = boostOptions(input({ water: { temperature: 53, target: 53, litres: 300 }, prices: NIGHT }));
    expect(hot[0]!.starts).toBe(false);
    expect(boostOptions(input({ water: { temperature: 40, target: 55 } }))).toEqual([]);
  });
});

describe('carrying it out', () => {
  let daikin: Awaited<ReturnType<typeof startDaikin>>, now: number, allowed: boolean, dir: string, over: Boost[], log: CommandLog, meanwhile: (() => void) | null;
  beforeEach(async () => { daikin = await startDaikin(); daikin.water = { target: 48, now: 44, settable: true }; daikin.left = 150; now = Date.now(); allowed = true; dir = mkdtempSync(join(tmpdir(), 'wattf-')); over = []; log = new CommandLog(dir); meanwhile = null; });
  afterEach(() => daikin.close());
  const runner = () => {
    const own = new OnectaControl({ device: 'boiler', part: 'tank', link: daikin.options, tokens: memoryTokens({ onecta: daikinToken() }), log, wait: async () => {} });
    const control = { set: own.set.bind(own), look: async () => { const seen = await own.look(); meanwhile?.(); meanwhile = null; return seen; }, left: () => own.left(), get busy() { return own.busy; }, get settled() { return own.settled; } };
    const boost = new BoostRunner({ dir, control, log, allowed: () => allowed, clock: () => now, done: (b) => over.push(b) });
    return { boost, async pass(minutes: number) { for (let m = 0; m < minutes; m++) { now += MINUTE; await boost.tick(); await control.settled; } } };
  };
  const wish = (minutes: number) => ({ at: now + minutes * MINUTE, aim: 55, gain: 0.2, asked: true });
  const sent = () => daikin.writes.map((w) => w.body);

  it('sets the boiler warmer at the agreed moment, and back once the water is warm', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(10));
    await pass(9);
    expect([sent(), daikin.reads]).toEqual([[], 0]);
    await pass(2);
    expect(sent()).toEqual([{ value: 55, path: SET }]);
    expect(boost.current).toMatchObject({ state: 'heating', before: 48, water: 44 });
    daikin.water.now = 52;
    await pass(12);
    expect(sent().length).toBe(1);
    daikin.water.now = 55;
    await pass(7);
    // back to 48, also when nobody could choose that here
    expect(sent()).toEqual([{ value: 55, path: SET }, { value: 48, path: SET }]);
    expect(over).toMatchObject([{ outcome: 'done', state: 'ended' }]);
    await pass(60);
    expect(sent().length).toBe(2);
  });
  it('does nothing when the computer slept through it, and says so', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(10));
    now += 3 * HOUR;
    await pass(1);
    expect(boost.current).toMatchObject({ outcome: 'missed', reason: expect.stringContaining('sliep') as string });
    expect(sent()).toEqual([]);
  });
  it('still begins when the computer was only a little late', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(10));
    now += 25 * MINUTE;
    await pass(1);
    expect(boost.current!.state).toBe('heating');
  });
  it('sets the boiler back first thing when WattF comes back too late', async () => {
    const first = runner();
    first.boost.plan(wish(0));
    await first.pass(1);
    expect(daikin.water.target).toBe(55);
    now += 8 * HOUR;
    const second = runner();
    await second.pass(1);
    expect(daikin.water.target).toBe(48);
    expect(second.boost.current!.state).toBe('ended');
  });
  it('gives up when the heat pump does not start', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    await pass(70);
    expect(boost.current).toMatchObject({ state: 'ended', outcome: 'failed', reason: expect.stringContaining('begon niet') as string });
    expect(daikin.water.target).toBe(48);
  });
  it('stops on request, and sets the boiler back', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    await pass(3);
    boost.cancel(boost.current!.id);
    expect(boost.current!.stopping).toBe(true);
    await pass(1);
    expect(boost.current).toMatchObject({ state: 'ended', outcome: 'stopped' });
    expect(daikin.water.target).toBe(48);
  });
  it('forgets a plan that someone calls off', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(5));
    boost.cancel(boost.current!.id);
    await pass(10);
    expect([boost.current, sent()]).toEqual([null, []]);
  });
  it('keeps trying to set it back, less and less often', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    await pass(2);
    daikin.water.now = 55;
    daikin.onCommand = 'ignore';
    await pass(120);
    expect(boost.current).toMatchObject({ state: 'ending', stuck: true });
    expect(sent().length).toBeLessThanOrEqual(6);
    daikin.onCommand = 'do';
    await pass(125);
    expect(boost.current).toMatchObject({ state: 'ended', outcome: 'done' });
    expect(daikin.water.target).toBe(48);
  });
  it('leaves a temperature alone that someone else chose in the meantime', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    await pass(2);
    daikin.water.target = 51;
    await pass(6);
    expect(boost.current).toMatchObject({ outcome: 'stopped', reason: expect.stringContaining('veranderd') as string });
    expect([daikin.water.target, sent().length]).toEqual([51, 1]);
  });
  it('sends nothing at all once operating is off, also not to undo', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    await pass(2);
    allowed = false;
    daikin.water.now = 55;
    await pass(30);
    expect([sent().length, boost.current!.state]).toEqual([1, 'heating']);
    allowed = true;
    await pass(1);
    expect(daikin.water.target).toBe(48);
  });
  it.each([['with operating off', () => { allowed = false; }, 'uit'], ['with too few requests left', () => { daikin.left = 50; }, 'verzoeken'], ['when Daikin does not allow it', () => { daikin.water.settable = false; }, 'niet te wijzigen'], ['when the boiler is as warm already', () => { daikin.water.target = 56; }, 'al op 56']])('does not begin %s', async (_, change, reason) => {
    const { boost, pass } = runner();
    boost.plan(wish(1));
    change();
    await pass(3);
    expect(sent()).toEqual([]);
    expect(boost.current).toMatchObject({ state: 'ended', outcome: 'missed', reason: expect.stringContaining(reason) as string });
  });
  it('waits a while for Daikin, and then says that it was away', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(1));
    daikin.up = false;
    await pass(40);
    expect(boost.current).toMatchObject({ outcome: 'missed', reason: 'Daikin was niet bereikbaar' });
    expect(sent()).toEqual([]);
  });
  it('sends nothing when operating is turned off while WattF looks', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    meanwhile = () => { allowed = false; };
    await pass(3);
    expect([sent(), boost.current]).toMatchObject([[], { state: 'ended', outcome: 'missed', reason: 'Daikin bedienen staat uit' }]);
  });
  it('sends nothing when someone calls it off while WattF looks', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    meanwhile = () => boost.cancel(boost.current!.id);
    await pass(3);
    expect([sent(), boost.current]).toEqual([[], null]);
  });
  it('goes back to the temperature that someone chose right before it began', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    meanwhile = () => { daikin.water.target = 51; };
    await pass(1);
    expect([sent(), boost.current!.state]).toEqual([[], 'planned']);
    await pass(1);
    expect(boost.current).toMatchObject({ state: 'heating', before: 51 });
    boost.cancel(boost.current!.id);
    await pass(2);
    expect(sent().map((w) => w.value)).toEqual([55, 51]);
  });
  it('does not begin when someone set the boiler as warm in the meantime, and never sets that back', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    meanwhile = () => { daikin.water.target = 55; };
    await pass(10);
    expect([sent(), daikin.water.target, boost.current!.outcome]).toEqual([[], 55, 'missed']);
  });
  it('leaves a temperature alone that someone chose while it was going back', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    await pass(1);
    boost.cancel(boost.current!.id);
    meanwhile = () => { daikin.water.target = 51; };
    await pass(20);
    expect([daikin.water.target, sent().length, boost.current!.state]).toEqual([51, 1, 'ended']);
  });
  it('does not set it back when operating is turned off just then, but does as soon as it is on again', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    await pass(1);
    boost.cancel(boost.current!.id);
    meanwhile = () => { allowed = false; };
    await pass(5);
    expect([sent().length, boost.current!.state]).toEqual([1, 'ending']);
    allowed = true;
    await pass(1);
    expect([daikin.water.target, boost.current!.state]).toEqual([48, 'ended']);
  });
  it('notices with operating off that someone set the boiler back', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    await pass(1);
    allowed = false;
    // Daikin may still report the old temperature
    boost.seen(48);
    now += 10 * MINUTE;
    boost.seen(55);
    boost.seen(undefined);
    expect(boost.current!.state).toBe('heating');
    boost.seen(48);
    expect([boost.current!.state, sent().length]).toEqual(['ended', 1]);
  });
  it('ends when Daikin refuses, and undoes nothing', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    daikin.onCommand = 400;
    await pass(1);
    expect(boost.current).toMatchObject({ state: 'ended', outcome: 'failed', reason: expect.stringContaining('weigert') as string });
    daikin.onCommand = 'do';
    daikin.water.target = 55;
    await pass(20);
    expect(daikin.water.target).toBe(55);
  });
  it('has one at a time', async () => {
    const { boost, pass } = runner();
    boost.plan(wish(0));
    await pass(1);
    expect(boost.plan(wish(60))).toBe(false);
  });
});

it('goes from the question to the boiler, and only with a yes', async () => {
  const daikin = await startDaikin(), evening = startOfDay(Date.now(), 1) + 20 * HOUR, dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  let clock = evening;
  daikin.water = { target: 50, now: 45, settable: true };
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 }));
  fileTokens(join(dir, 'tokens.json')).set('onecta', daikinToken());
  const first = startOfDay(evening, -14), dear = (i: number) => (first + i * HOUR >= startOfDay(evening, 1) + 6 * HOUR ? 0.6 : 0.02);
  const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, dear), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(first, 17 * 24) };
  const running = await startMeter((home.config.devices[0]!.link as { host: string }).host, { dir, sources, clock: () => clock, boiler: { ...daikin.options, litres: 300 } });
  const server = createApp(running, dir);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const put = async (path: string, body: unknown) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/${path}`, { method: 'PUT', body: JSON.stringify(body) }), { engine } = running;
  try {
    await engine.hub.poll(true);
    expect(engine.state().boost).toBeNull();
    const { boost } = await (await put('settings', { operateDaikin: true })).json() as State;
    expect(boost!.question!.gain).toBeGreaterThan(0.1);
    expect(boost!.options.length).toBeGreaterThan(8);
    expect((await put('boost', { at: 1, stop: 'x' })).status).toBe(400);
    // an old question, and a no
    expect((await (await put('boost', { id: 'oud', yes: true })).json() as State).boost!.current).toBeNull();
    expect((await (await put('boost', { id: boost!.question!.id, yes: false })).json() as State).boost).toMatchObject({ current: null, question: null });
    clock += HOUR;
    await engine.boost!.tick();
    expect(engine.state().boost!.question).toBeNull();
    // someone picks a moment after all
    const { at: chosen } = engine.state().boost!.options[2]!;
    expect((await (await put('boost', { at: chosen })).json() as State).boost!.current).toMatchObject({ state: 'planned', at: chosen, asked: false });
    expect(daikin.writes).toEqual([]);
    // a moment that has passed never begins, also not when it was on the screen before
    engine.stopBoost(engine.state().boost!.current!.id);
    for (const past of [clock - 3 * HOUR, clock]) {
      expect(engine.planBoost(past)).toBe(false);
      expect((await (await put('boost', { at: past })).json() as State).boost!.current).toBeNull();
    }
    expect(engine.planBoost(chosen + 1)).toBe(false);
    // beginning now is an order of its own
    const plan = vi.spyOn(engine.boost!, 'plan').mockReturnValue(true);
    await put('boost', { now: true });
    expect(plan.mock.lastCall![0].at).toBe(clock);
    plan.mockRestore();
    expect((await put('boost', { now: false })).status).toBe(400);
    expect((await (await put('boost', { at: chosen })).json() as State).boost!.current!.state).toBe('planned');
    clock = chosen;
    await engine.boost!.tick();
    expect(daikin.writes.map((w) => w.body.value)).toEqual([55]);
  } finally {
    server.closeAllConnections();
    server.close();
    await running.stop();
    await daikin.close();
    await home.close();
  }
});
