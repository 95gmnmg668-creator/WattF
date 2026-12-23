import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { parseConfig } from '../server/config.ts';
import type { Sources } from '../server/engine.ts';
import { ownAppliance, startMeter } from '../server/meter.ts';
import { Recogniser } from '../server/recogniser.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { market, weather } from './helpers.ts';

/** Invented appliances: [minutes since the start, watts] each time the power changes. */
const RUNS: Record<string, [number, number][]> = {
  // fills first, heats once, then only turns
  washer: [[0, 90], [4, 2050], [20, 120], [70, 350], [80, 0]],
  // the heating pauses briefly whenever the drum turns the other way
  dryer: [[0, 200], ...Array.from({ length: 15 }, (_, i): [number, number][] => [[0.2 + i * 3.3, 2600], [3.2 + i * 3.3, 200]]).flat(), [60, 0]],
  dishwasher: [[0, 80], [3, 2300], [18, 80], [50, 2300], [61, 60], [75, 0]],
  kettle: [[0, 2000], [3, 0]],
  // warms up, then switches on and off
  oven: [[0, 2500], [10, 40], ...Array.from({ length: 10 }, (_, i): [number, number][] => [[13 + i * 3.6, 2500], [14.2 + i * 3.6, 40]]).flat(), [49, 0]],
  bakedLong: [[0, 2500], [7, 40], ...Array.from({ length: 20 }, (_, i): [number, number][] => [[10 + i * 3.2, 2500], [11 + i * 3.2, 40]]).flat(), [74, 0]],
  hob: [[0, 2500], [2, 0], [9, 2500], [12, 0]]
};
const MINUTE = 60_000;
const wattsAt = (name: string, minutes: number) => (minutes < 0 ? 0 : RUNS[name]!.findLast(([from]) => minutes >= from)?.[1] ?? 0);

interface Use { name: string; phase: number; at: number; stretch?: number }
/** Each story starts half a day after the one before it. */
let clock = 1e12;
/** The meter during some hours: a fridge, a slowly changing heat pump and the given appliances, every 5 seconds. */
function* meter(uses: Use[], minutes: number, sun = 0) {
  clock += 12 * HOUR;
  for (let ms = 0; ms <= minutes * MINUTE; ms += 5000) {
    const m = ms / MINUTE, watts = [150 + (m % 50 < 15 ? 90 : 0), 700 + 400 * Math.sin(m / 25), 60];
    for (const u of uses) watts[u.phase]! += wattsAt(u.name, (m - u.at) / (u.stretch ?? 1));
    yield { at: clock + ms, watts: watts.map((w, i) => Math.round(w + 12 * Math.sin(ms * (i + 1)) - (sun * (1 + Math.sin(m / 9))) / 6)) };
  }
}
const devices = parseConfig({ devices: [...['washer', 'dryer', 'dishwasher', 'oven'].map((id) => ({ id, kind: id, name: id })), ownAppliance('Mijn frituurpan')] }).devices;
const folder = () => mkdtempSync(join(tmpdir(), 'wattf-recognise-'));

function learn(r: Recogniser, name: string, phase: number, others: Use[] = []) {
  expect(r.start(name)).toBe(true);
  for (const x of meter([{ name, phase, at: 3 }, ...others], 240)) r.add(x.at, x.watts);
  expect(r.recording).toBeNull();
}
function taught() {
  const r = new Recogniser(folder(), devices);
  learn(r, 'washer', 0);
  learn(r, 'dryer', 2);
  learn(r, 'dishwasher', 0);
  return r;
}
/** What it says at each of these minutes. */
function watch(r: Recogniser, uses: Use[], at: number[], sun = 0) {
  const said: string[] = [];
  for (const x of meter(uses, Math.max(...at), sun)) {
    r.add(x.at, x.watts);
    if (at.includes((x.at - clock) / MINUTE)) said.push(r.matches(x.at).filter((m) => m.share >= 0.8).map((m) => m.id).sort().join('+'));
  }
  return said;
}

let stop: (() => Promise<void>) | undefined;
afterEach(async () => { await stop?.(); stop = undefined; });

it('knows an oven that switches on and off, also when it bakes longer, next to a kettle and a hob', () => {
  const r = taught();
  learn(r, 'oven', 0);
  expect(watch(r, [{ name: 'kettle', phase: 0, at: 2 }, { name: 'hob', phase: 0, at: 8 }], [4, 9, 18, 30])).toEqual(['', '', '', '']);
  expect(watch(r, [{ name: 'bakedLong', phase: 0, at: 10 }, { name: 'dryer', phase: 2, at: 20 }], [17, 40, 80])).toEqual(['oven', 'dryer+oven', 'dryer+oven']);
});

it('tells when a washer is done if someone told so during the recording', () => {
  const r = new Recogniser(folder(), devices);
  r.start('washer');
  for (const x of meter([{ name: 'washer', phase: 0, at: 3 }], 83)) r.add(x.at, x.watts);
  r.finish('washer');
  const run = meter([{ name: 'washer', phase: 0, at: 10 }], 50);
  for (const x of run) r.add(x.at, x.watts);
  const [match] = r.matches(clock + 50 * MINUTE);
  expect(match).toMatchObject({ id: 'washer', busy: true, heating: false });
  expect((match!.ends! - clock) / MINUTE).toBeCloseTo(90, 0);
});

it('takes an appliance with a name of its own', () => {
  expect(ownAppliance('Mijn frituurpan')).toEqual({ id: 'eigen-mijn-frituurpan', kind: 'other', name: 'Mijn frituurpan' });
  expect(ownAppliance(' ?')).toBeNull();
  const r = new Recogniser(folder(), devices);
  expect(r.start('eigen-mijn-frituurpan')).toBe(true);
});

it('ends a recording by itself and knows the appliance the next time', () => {
  const r = taught();
  expect(r.status('dryer')).toMatchObject({ recordings: 1, recording: null, result: 'learned' });
  expect(watch(r, [{ name: 'dryer', phase: 2, at: 10 }], [5, 25, 55])).toEqual(['', 'dryer', 'dryer']);
});

it('tells appliances apart that run at the same time, also with sun and a different length', () => {
  expect(watch(taught(), [{ name: 'dryer', phase: 2, at: 10, stretch: 0.8 }, { name: 'dishwasher', phase: 0, at: 20, stretch: 1.1 }], [90], 3000)).toEqual(['dishwasher+dryer']);
});

it('does not mistake a kettle or the same power on another phase for an appliance', () => {
  expect(watch(taught(), [{ name: 'kettle', phase: 0, at: 5 }, { name: 'kettle', phase: 2, at: 15 }, { name: 'washer', phase: 1, at: 20 }], [7, 17, 32, 45])).toEqual(['', '', '', '']);
});

it('does not learn or recognise a linked appliance, also when it was recorded before', () => {
  const dir = folder(), run: Use[] = [{ name: 'dishwasher', phase: 0, at: 5 }], now = clock + 80 * MINUTE;
  const before = new Recogniser(dir, devices);
  learn(before, 'dishwasher', 0);
  watch(before, run, [80]);
  expect(before.matches(now).map((m) => m.id)).toContain('dishwasher');
  const r = new Recogniser(dir, devices.map((d) => (d.id === 'dishwasher' ? { ...d, link: { type: 'homewizard' as const, host: '127.0.0.1' } } : d)));
  watch(r, run, [80]);
  expect(r.matches(now)).toEqual([]);
  expect(r.learns('dishwasher')).toBe(false);
  expect(r.start('dishwasher')).toBe(false);
  expect(r.start('washer')).toBe(true);
});

it('says so when something else big was on during a recording, and prefers a clean one', () => {
  const r = new Recogniser(folder(), devices);
  learn(r, 'dryer', 2, [{ name: 'washer', phase: 1, at: 4 }]);
  expect(r.status('dryer')).toMatchObject({ recordings: 1, result: 'mixed' });
  learn(r, 'dryer', 2);
  expect(r.status('dryer')).toMatchObject({ recordings: 1, result: 'learned' });
});

it('shows during a recording what it sees, and when other things may come on', () => {
  const r = new Recogniser(folder(), devices), seen = new Map<number, ReturnType<Recogniser['status']>['recording']>();
  let highest = 0;
  r.start('dryer');
  for (const x of meter([{ name: 'kettle', phase: 0, at: 2 }, { name: 'dryer', phase: 2, at: 8 }, { name: 'washer', phase: 1, at: 20 }], 32)) {
    r.add(x.at, x.watts);
    if (x.at <= clock + 30 * MINUTE) highest = Math.max(highest, x.watts.reduce((a, b) => a + b, 0));
    seen.set((x.at - clock) / MINUTE, r.status('dryer').recording);
  }
  // a kettle is on too shortly to be the dryer
  expect(seen.get(1)).toMatchObject({ stage: 'waiting', begun: null, watts: null, heats: [] });
  expect(seen.get(7)).toMatchObject({ stage: 'waiting', begun: null });
  expect(seen.get(11)).toMatchObject({ stage: 'alone', heating: true, doubt: false });
  expect((seen.get(11)!.begun! - clock) / MINUTE).toBeCloseTo(8, 0);
  expect(seen.get(16)).toMatchObject({ stage: 'free' });
  expect(seen.get(30)).toMatchObject({ stage: 'enough', doubt: false });
  const { line, heats } = seen.get(30)!;
  expect(line.length).toBeLessThanOrEqual(150);
  expect(Math.max(...line.map((p) => p.watts))).toBe(highest);
  expect(heats).toHaveLength(1);
  // stopped halfway, and still good enough for the next time
  expect(r.stop('dryer')).toBe(true);
  expect(r.status('dryer')).toMatchObject({ recordings: 1, recording: null, result: 'learned', last: { heats: [{}] } });
  expect(watch(r, [{ name: 'dryer', phase: 2, at: 10 }], [5, 25])).toEqual(['', 'dryer']);
});

it('keeps nothing when nothing went on, and stops waiting', () => {
  const dir = folder(), r = new Recogniser(dir, devices);
  r.start('washer');
  expect(r.start('dryer')).toBe(false);
  for (const x of meter([], 50)) r.add(x.at, x.watts);
  expect(r.status('washer')).toEqual({ recordings: 0, recording: null, result: 'nothing', last: null });
  expect(readdirSync(dir)).toEqual([]);
});

it('remembers recordings after a restart and forgets them completely when asked', () => {
  const dir = folder(), r = new Recogniser(dir, devices);
  learn(r, 'dryer', 2);
  expect(new Recogniser(dir, devices).status('dryer').recordings).toBe(1);
  expect(r.forget('dryer')).toBe(true);
  expect(readdirSync(join(dir, 'recognise'))).toEqual(['profiles.json']);
  expect(new Recogniser(dir, devices).status('dryer').recordings).toBe(0);
});

it('shows the estimate in the meter mode, and goes on reading for a recording when no screen is open', async () => {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 }));
  const sources: Sources = {
    market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }),
    weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24, () => ({ isDay: false }))
  };
  const dir = folder();
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ keepReading: false }));
  const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, { dir, sources });
  stop = async () => { await running.stop(); await home.close(); };
  const server = createApp(running, folder());
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  const learnt = (body: object) => fetch(`http://127.0.0.1:${port}/api/learn`, { method: 'PUT', body: JSON.stringify(body) });
  expect((await learnt({ device: 'p1', action: 'start' })).status).toBe(409);
  expect((await learnt({ device: 'dryer', action: 'explode' })).status).toBe(400);
  expect(home.requests).toEqual([]);
  const state = await (await learnt({ device: 'dryer', action: 'start' })).json() as { devices: { id: string; recognise?: object }[] };
  expect(state.devices.find((d) => d.id === 'dryer')!.recognise).toMatchObject({ recordings: 0, guess: null, recording: { begun: null, stage: 'waiting' }, result: null });
  await expect.poll(() => home.requests.length, { timeout: 4000 }).toBeGreaterThan(0);
  expect((await learnt({ device: 'dryer', action: 'cancel' })).status).toBe(200);
  server.close();

  const r = running.engine.recogniser!, now = Date.now();
  await running.engine.hub.poll(true);
  r.start('dryer');
  for (const x of meter([{ name: 'dryer', phase: 2, at: 3 }], 240)) r.add(x.at, x.watts);
  for (const x of meter([{ name: 'dryer', phase: 2, at: 10 }], 30)) r.add(x.at - clock + now - 30 * MINUTE, x.watts);
  const dryer = running.engine.state().devices.find((d) => d.id === 'dryer')!;
  expect(dryer).toMatchObject({ availability: 'unlinked', recognise: { recordings: 1, guess: { likely: true, busy: true } }, report: { power: { quality: 'estimated' } } });
  expect(dryer.report.power!.value).toBeGreaterThan(2200);
}, 15_000);
