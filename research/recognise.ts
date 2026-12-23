// How often WattF recognises an appliance, tested on measurements of real appliances from the public tracebase dataset.
//   git clone --depth 1 https://github.com/areinhardt/tracebase
//   node research/recognise.ts <folder of tracebase> [recordings per appliance] [seconds between readings] [days]
// RECORDED=late or RECORDED=any lets other things come on during the recording, after 7 minutes or at any moment.
// STOPPED=20 stops the recording after 20 minutes.
// The dataset (Reinhardt et al., 2012, Open Database License) is not part of WattF.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Blocks, joined, profileOf, recognise, type Block, type Profile } from '../shared/recognise.ts';

const [root, recordings = '1', seconds = '5', days = '200'] = process.argv.slice(2);
const MODE = process.env.RECORDED ?? 'clean', CUT = Number(process.env.STOPPED ?? 0);
if (!root) throw new Error('geef de map van tracebase');
const STEP = 5000, COUNT = 17_280, MINUTE = 60_000, LIKELY = 0.8, every = Math.max(1, Math.round(Number(seconds) / 5));
const MACHINES = { wasmachine: 'Washingmachine', droger: 'LaundryDryer', vaatwasser: 'Dishwasher' };
const OTHERS = ['Refrigerator', 'WaterKettle', 'TV-LCD', 'PC-Desktop', 'Coffeemaker', 'MicrowaveOven', 'Cookingstove', 'Iron', 'VacuumCleaner', 'Toaster', 'BeanToCupCoffeemaker'];

// the same days every time
let seed = 7;
const random = () => { seed = (seed * 1_664_525 + 1_013_904_223) >>> 0; return seed / 2 ** 32; };
const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]!;

const files = (kind: string) => readdirSync(join(root, 'complete', kind)).filter((f) => f.endsWith('.csv')).sort();
const loaded = new Map<string, Float32Array>();
/** One day of one appliance, a value every 5 seconds. */
function load(kind: string, file: string): Float32Array {
  const known = loaded.get(kind + file);
  if (known) return known;
  const day = new Float32Array(COUNT).fill(-1);
  for (const line of readFileSync(join(root!, 'complete', kind, file), 'latin1').split('\n')) {
    const m = / (\d+):(\d+):(\d+);(\d+)/.exec(line);
    if (m) day[Math.floor((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) / 5)] = Number(m[4]);
  }
  for (let i = 0, last = 0; i < COUNT; i++) { if (day[i]! < 0) day[i] = last; else last = day[i]!; }
  loaded.set(kind + file, day);
  return day;
}

function blocksOf(day: Float32Array): Block[] {
  const blocks = new Blocks(), all = new Set<Block>();
  day.forEach((w, i) => { blocks.add(i * STEP, [w]); for (const b of blocks.list) all.add(b); });
  return [...all];
}

/** Machines with at least two days on which they heated, so that one can be the recording and another the test. */
function machines(kind: string) {
  const byDevice = Map.groupBy(files(kind), (f) => /([0-9A-F]{6})_/.exec(f)?.[1] ?? 'zonder nummer');
  return [...byDevice.values()].map((list) => list.slice(0, 14).flatMap((file) => {
    const day = load(kind, file), blocks = blocksOf(day), run = blocks.filter((b) => b.start - blocks[0]!.start < 180 * MINUTE);
    const profile = run.every((b) => b.end != null) ? profileOf(run, 1, COUNT * STEP) : null;
    return profile ? [{ day, profile }] : [];
  })).filter((m) => m.length >= 2);
}

/** An invented heat pump that heats the house in long, changing runs and the hot water once. */
function heatPump() {
  const day = new Float32Array(COUNT), water = Math.floor(random() * COUNT);
  let on = true, left = 0, watts = 600;
  for (let i = 0; i < COUNT; i++) {
    if (--left < 0) { on = !on; left = on ? 1000 + random() * 2500 : 200 + random() * 600; watts = 500 + random() * 1200; }
    watts += (random() - 0.5) * 12;
    day[i] = i >= water && i < water + 500 ? 1800 + (800 * (i - water)) / 500 : on ? Math.min(2200, Math.max(400, watts)) : 15;
  }
  return day;
}

interface Oven { watts: number; warm: number; on: number; every: number; first: number }
/** An invented oven, since tracebase has none: it warms up and then switches on and off. No two runs are the same. */
function bake(oven: Oven, start: number) {
  const day = new Float32Array(COUNT), vary = () => 1 + (random() - 0.5) * 0.4, end = start + 12 * (20 + random() * 50), power = 1 + (random() - 0.5) * 0.04;
  let i = start;
  for (const stop = i + oven.warm * vary() * 12; i < stop; i++) day[i] = oven.watts * oven.first * power;
  while (i < end) {
    const every = oven.every * vary() * 12, on = oven.on * vary() * 12;
    for (let k = 0; k < every && i < COUNT; k++, i++) day[i] = k > every - on ? oven.watts * power : 30;
  }
  return day;
}
const anOven = (): Oven => ({ watts: 1800 + random() * 1200, warm: 7 + random() * 8, on: 0.7 + random() * 1.2, every: 2.5 + random() * 2.5, first: random() < 0.5 ? 1 : 1.3 });

/** Records `day` of a machine on its phase, in a house where other things go on. */
function record(day: Float32Array, name: string, phase: number, phases: number): Profile | null {
  const own = blocksOf(day).sort((a, b) => a.start - b.start), first = Math.floor(own[0]!.start / STEP), ownRun = own.filter((b) => b.start - own[0]!.start < 180 * MINUTE);
  const last = Math.max(...ownRun.map((b) => (b.end ?? COUNT * STEP) / STEP)), from = Math.max(0, first - 24), to = CUT ? Math.min(COUNT, first + CUT * 12) : Math.min(COUNT, last + 120);
  const house = Array.from({ length: phases }, () => new Float32Array(COUNT));
  const add = (d: Float32Array, p: number, shift = 0, free = 0) => { for (let i = 0; i < COUNT; i++) { const j = i - shift; if (i >= free && j >= 0 && j < COUNT) house[p % phases]![i]! += d[j]!; } };
  add(day, phase);
  if (MODE !== 'clean') {
    const free = MODE === 'late' ? first + 84 : 0;
    add(heatPump(), Math.floor(random() * 3));
    add(load('Refrigerator', pick(others[0]!.files)), Math.floor(random() * 3));
    // each of these goes on once somewhere in the recording
    for (const o of others.slice(1)) if (random() < 0.4) { const d = load(o.kind, pick(o.files)), b = blocksOf(d).sort((x, y) => x.start - y.start)[0]; if (b) add(d, Math.floor(random() * 3), Math.floor((free || from) + random() * (to - (free || from)) - b.start / STEP), free); }
    for (const k of known) if (k.name !== name && random() < 0.35) { const d = pick(pick(k.list)).day, b = blocksOf(d).sort((x, y) => x.start - y.start)[0]!; add(d, Math.floor(random() * 3), Math.floor((free || from) + random() * (to - (free || from)) - b.start / STEP), free); }
  }
  const blocks = new Blocks(), all = new Set<Block>();
  for (let i = from; i < to; i++) { blocks.add(i * STEP, house.map((p) => p[i]! + (random() - 0.5) * 10)); for (const b of blocks.list) all.add(b); }
  return profileOf([...all], phases, to * STEP);
}

const known = Object.entries(MACHINES).map(([name, kind]) => ({ name, list: machines(kind) }));
console.log(known.map((k) => `${k.list.length} x ${k.name}`).join(', '));
const others = OTHERS.map((kind) => ({ kind, files: files(kind).slice(0, 60) }));

for (const phases of [3, 1]) {
  const score = new Map([...known.map((k) => k.name), 'oven'].map((name) => [name, { runs: 0, found: 0, claims: 0, right: 0 }]));
  for (let d = 0; d < Number(days); d++) {
    const house = Array.from({ length: phases }, () => new Float32Array(COUNT)), profiles: Record<string, Profile[]> = {}, truth = new Map<string, Block[]>();
    const plug = (day: Float32Array, phase: number, shift = 0) => { for (let i = 0; i < COUNT; i++) house[phase % phases]![i]! += day[(i - shift + COUNT) % COUNT]!; };
    for (const { name, list } of known) {
      const days = [...pick(list)].map((x) => ({ x, r: random() })).sort((a, b) => a.r - b.r).map((o) => o.x);
      const learned = days.slice(0, Math.min(Number(recordings), days.length - 1)), today = days[learned.length]!, phase = Math.floor(random() * 3);
      profiles[name] = learned.flatMap((l) => { const keep = seed, p = record(l.day, name, phase, phases); seed = keep; return p ? [p] : []; });
      truth.set(name, []);
      if (random() > 0.7) continue;
      const shift = Math.floor((random() - 0.5) * 1400);
      plug(today.day, phase, shift);
      truth.set(name, joined(blocksOf(today.day.map((_, i) => today.day[(i - shift + COUNT) % COUNT]!))).filter((b) => b.end != null && b.end - b.start >= 5 * MINUTE));
    }
    const oven = anOven(), learned = bake(oven, 1000), ovenPhase = Math.floor(random() * 3), ovenProfile = profileOf(blocksOf(learned), 1, COUNT * STEP);
    profiles.oven = ovenProfile ? [{ ...ovenProfile, phase: ovenPhase % phases, phases }] : [];
    truth.set('oven', []);
    if (random() < 0.7) {
      const today = bake(oven, Math.floor(COUNT * (0.6 + random() * 0.2)));
      plug(today, ovenPhase);
      truth.set('oven', joined(blocksOf(today)).filter((b) => b.end != null && b.end - b.start >= 4 * MINUTE));
    }
    for (const o of others) if (o.kind === 'Refrigerator' || random() < 0.6) plug(load(o.kind, pick(o.files)), Math.floor(random() * 3));
    plug(heatPump(), Math.floor(random() * 3));

    const blocks = new Blocks(), claims: { id: string; blocks: Block[] }[] = [];
    for (let i = 0; i < COUNT; i += every) {
      blocks.add(i * STEP, house.map((p) => p[i]! + (random() - 0.5) * 10));
      if (i % 12) continue;
      for (const m of recognise(blocks.list, profiles, i * STEP, phases)) {
        if (m.share >= LIKELY && !claims.some((c) => c.id === m.id && c.blocks.some((b) => m.blocks.some((x) => x.start === b.start)))) claims.push(m);
      }
    }
    const together = (a: Block[], b: Block[]) => a.some((x) => b.some((y) => Math.min(x.end ?? Infinity, y.end ?? Infinity) - Math.max(x.start, y.start) > 3 * MINUTE));
    for (const [name, real] of truth) {
      const s = score.get(name)!, mine = claims.filter((c) => c.id === name), right = mine.filter((c) => together(c.blocks, real));
      if (real.length) s.runs++;
      if (right.length) s.found++;
      s.claims += mine.length;
      s.right += right.length;
    }
  }
  for (const [name, s] of score) console.log(`${phases === 3 ? 'per fase' : 'alleen totaal'}, ${name}: ${s.found} van ${s.runs} dagen herkend (${Math.round((100 * s.found) / s.runs)}%), ${s.right} van ${s.claims} keer "waarschijnlijk" klopte (${Math.round((100 * s.right) / s.claims)}%)`);
}
