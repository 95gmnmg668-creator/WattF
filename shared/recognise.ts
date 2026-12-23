/**
 * Recognises appliances in the power of the whole house. Washers, dryers and dishwashers heat with a fixed power, so they
 * switch on and off in clear steps. WattF looks only at those steps: a slowly changing heat pump or passing clouds do not
 * matter much then. The outcome is always an estimate.
 */

const MINUTE = 60_000;
/** Smaller steps drown in everything else that switches in a house. */
const SMALLEST = 300;
/** Without readings for this long, nobody knows what switched in the meantime. */
const HOLE = MINUTE;
/** A kettle is done sooner than this. */
const KETTLE = 6 * MINUTE;
/** A shorter interruption does not end a block. */
const PULSE = 1.5 * MINUTE;
const LONGEST = 5 * 60 * MINUTE;

/**
 * A period in which something took a fixed power on top of the rest. `end` is null while it is still on. `rise` is the step
 * at the start. `watts` is the step at the end once it is known: a cold element takes more, and a motor may go on.
 */
export interface Block { phase: number; rise: number; watts: number; start: number; end: number | null }

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[list.length >> 1]!;

/** Finds the blocks in one phase. */
class Phase {
  private level: number | null = null;
  private recent: number[] = [];
  private moved: { at: number; watts: number }[] = [];
  private last = 0;
  private open: Block[] = [];
  private phase: number;

  constructor(phase: number) { this.phase = phase; }

  /** Returns the blocks that changed: new ones and ones that ended. */
  add(at: number, watts: number): Block[] {
    const hole = this.last > 0 && at - this.last > HOLE, before = this.level;
    this.last = at;
    if (before == null || hole) {
      this.level = watts;
      this.recent = [watts];
      this.moved = [];
      if (before != null) this.open = this.open.filter((b) => watts - before > -0.6 * b.watts);
      return [];
    }
    if (!this.moved.length && Math.abs(watts - before) < SMALLEST / 2) {
      this.recent = [...this.recent.slice(-5), watts];
      this.level = middle(this.recent);
      return [];
    }
    // back where it was: only a short pulse
    if (Math.abs(watts - before) < SMALLEST / 2) { this.settle(before); return []; }
    // wait until the new level holds, so that a start-up peak is not mistaken for a block. A drum that turns on top of it may
    this.moved.push({ at, watts });
    const values = this.moved.slice(-3).map((m) => m.watts), slow = this.moved.length > 12;
    const now = slow ? middle(this.moved.slice(-9).map((m) => m.watts)) : middle(values), step = now - before, from = this.moved[0]!.at;
    if (!slow && (values.length < 3 || Math.max(...values) - Math.min(...values) > Math.max(80, 0.15 * Math.abs(step)))) return [];
    this.settle(now);
    if (step >= SMALLEST) {
      const block: Block = { phase: this.phase, rise: step, watts: step, start: from, end: null };
      this.open.push(block);
      return [block];
    }
    return step <= -SMALLEST ? this.close(-step, from) : [];
  }

  private settle(level: number) { this.level = level; this.recent = [level]; this.moved = []; }

  /** Which blocks ended: the one that fits best, or two that ended together. The step down is often smaller than the step up. */
  private close(watts: number, at: number): Block[] {
    this.open = this.open.filter((b) => at - b.start < LONGEST);
    const sets = this.open.flatMap((a, i) => [[a], ...this.open.slice(i + 1).map((b) => [a, b])]);
    const total = (set: Block[]) => set.reduce((n, b) => n + b.rise, 0), off = (set: Block[]) => Math.abs(total(set) - watts);
    const best = sets.filter((set) => watts > 0.75 * total(set) - 100 && watts < 1.1 * total(set) + 100).sort((a, b) => off(a) - off(b))[0];
    if (!best) return [];
    const share = watts / total(best);
    for (const b of best) { b.end = at; b.watts = b.rise * share; }
    this.open = this.open.filter((b) => !best.includes(b));
    return best;
  }
}

/** Finds the blocks in the readings of the meter: one number per phase, or only the total. */
export class Blocks {
  private phases: Phase[] = [];
  /** Oldest first. */
  list: Block[] = [];

  add(at: number, watts: number[]) {
    if (this.phases.length !== watts.length) { this.phases = watts.map((_, i) => new Phase(i)); this.list = []; }
    watts.forEach((w, i) => { for (const b of this.phases[i]!.add(at, w)) if (!this.list.includes(b)) this.list.push(b); });
    this.list = this.list.filter((b) => at - (b.end ?? b.start) < LONGEST);
  }
}

/**
 * One recorded run: the blocks in order, in minutes from the first one. `mixed`: something else big came on so soon that
 * nobody knows for sure which of the two it is.
 * `cycle` is for an oven: after warming up it switches on and off all the time, as often as someone bakes long. Then
 * `blocks` holds the warming up only, and the cycle how long and how often it is on, in minutes.
 */
export interface Profile { phase: number; phases: number; rise: number; watts: number; blocks: { from: number; minutes: number }[]; mixed: boolean; cycle?: { watts: number; on: number; every: number }; /** Minutes from the first block until someone said that it was done. */ length?: number }

/** Average power, in which a longer block counts for more. */
function power(run: Block[], now: number) {
  let sum = 0, time = 0;
  for (const b of run) { const long = (b.end ?? now) - b.start + 1; sum += b.watts * long; time += long; }
  return sum / time;
}
const similar = (a: number, b: number) => Math.abs(Math.log(a / b));

/** A dryer that turns its drum the other way switches its heating off for some seconds. That is still one block. */
export function joined(blocks: Block[]): Block[] {
  const out: Block[] = [];
  for (const b of [...blocks].sort((x, y) => x.start - y.start)) {
    const before = out.findLast((o) => o.phase === b.phase && o.end != null && b.start >= o.end && b.start - o.end < PULSE && similar(o.watts, b.watts) < 0.15);
    if (before) Object.assign(before, { end: b.end, watts: b.end == null ? before.watts : b.watts });
    else out.push({ ...b });
  }
  return out;
}

/** Fewer times on and off could be a coincidence. */
const CYCLES = 4;
/** What switches on and off regularly after `first`. An oven may use another element for that than for warming up. */
function cycleAfter(first: Block, blocks: Block[]) {
  const later = blocks.filter((b) => b.phase === first.phase && b.end != null && b.start >= (first.end ?? Infinity) && b.end - b.start < 5 * MINUTE);
  const groups = later.map((x) => later.filter((b) => similar(b.watts, x.watts) < 0.1)), own = groups.sort((a, b) => b.length - a.length)[0] ?? [];
  if (own.length < CYCLES) return null;
  const every = middle(own.slice(1).map((b, i) => b.start - own[i]!.start));
  return every > 12 * MINUTE ? null : { own, watts: middle(own.map((b) => b.watts)), on: middle(own.map((b) => b.end! - b.start)) / MINUTE, every: every / MINUTE };
}

/** Once an appliance has been on this long WattF knows which one it is, and then other things may come on as well. */
export const ALONE = 7 * MINUTE;

/** The blocks of the appliance that is being recorded, as far as anyone can tell now. Something that is on only shortly is not it. */
export function ownBlocks(blocks: Block[], now: number): Block[] {
  const all = joined(blocks).filter((b) => (b.end ?? now) - b.start >= MINUTE / 2), long = (b: Block) => (b.end ?? now) - b.start;
  const main = all.find((b) => long(b) >= 5 * MINUTE) ?? all.find((b) => long(b) >= 2 * MINUTE && cycleAfter(b, blocks)) ?? all.find((b) => b.end == null);
  if (!main) return [];
  const cycle = cycleAfter(main, blocks);
  return [main, ...(cycle ? cycle.own : all.filter((b) => b !== main && b.start > main.start && b.phase === main.phase && similar(b.watts, main.watts) < 0.15))];
}

/** Makes a profile from the blocks of one recording. null when nothing stood out enough to be recognised later. */
export function profileOf(blocks: Block[], phases: number, until: number): Profile | null {
  const long = joined(blocks).map((b) => ({ ...b, minutes: ((b.end ?? until) - b.start) / MINUTE })).filter((b) => b.minutes >= 1);
  // someone starts the appliance right away, so the first long block is most likely its own
  const main = long.find((b) => b.minutes >= 5) ?? long.find((b) => b.minutes >= 2 && cycleAfter(b, blocks));
  if (!main) return null;
  const cycle = cycleAfter(main, blocks);
  if (cycle) {
    const strange = long.some((b) => b.minutes >= 5 && b.start !== main.start && b.start < main.start + ALONE);
    return { phase: main.phase, phases, rise: main.rise, watts: main.watts, blocks: [{ from: 0, minutes: main.minutes }], mixed: strange, cycle: { watts: cycle.watts, on: cycle.on, every: cycle.every } };
  }
  const own = long.filter((b) => b.phase === main.phase && similar(b.watts, main.watts) < 0.15), mixed = long.some((b) => !own.includes(b) && b.minutes >= 5 && b.start < main.start + ALONE);
  return { phase: main.phase, phases, rise: main.rise, watts: main.watts, blocks: own.map((b) => ({ from: (b.start - own[0]!.start) / MINUTE, minutes: b.minutes })), mixed };
}

/** `share`: how likely this appliance is compared with the others and with something unknown. */
export interface Match { id: string; share: number; since: number; watts: number; blocks: Block[]; /** Heating now, or about to according to the recording. */ busy: boolean; heating: boolean; /** When it is done, if the recording tells. */ ends: number | null }

/** Spread that is normal between two runs of one machine. */
const SPREAD = { watts: 0.045, minutes: 0.5, pause: 0.5, extra: 2.5 };
/** Weight of "something else": higher means more often no answer. */
const UNKNOWN = 0.05;
/** A run that ended longer ago says nothing any more, and part of it may be forgotten already. */
const PAST = 150 * MINUTE;

/** How far a run is from a profile; 0 is exactly the same. What has yet to come does not count. */
function distance(run: Block[], profile: Profile, now: number): number {
  let sum = 0;
  const add = (off: number, spread: number) => { sum += (off / spread) ** 2; };
  const done = run.filter((b) => b.end != null);
  add(done.length ? similar(power(done, now), profile.watts) : similar(run[0]!.rise, profile.rise), SPREAD.watts);
  run.forEach((b, i) => {
    const known = profile.blocks[i], minutes = ((b.end ?? now) - b.start) / MINUTE;
    if (!known) return add(1, 1 / SPREAD.extra);
    if (b.end != null || minutes > known.minutes) add(similar(minutes + 1, known.minutes + 1), SPREAD.minutes);
    if (i > 0) add(similar((b.start - run[0]!.start) / MINUTE + 5, known.from + 5), SPREAD.pause);
  });
  const next = profile.blocks[run.length], late = next && (now - run[0]!.start) / MINUTE > 1.4 * next.from + 5;
  if (late) add(profile.blocks.length - run.length, 1 / SPREAD.extra);
  return sum;
}

/** The latest run that could be this profile: blocks of the same power, not further apart than in the recording. */
function runOf(blocks: Block[], profile: Profile): Block[] {
  const fits = blocks.filter((b) => b.phase === profile.phase && (b.end == null ? Math.min(similar(b.rise, profile.rise), similar(b.rise, profile.watts)) : similar(b.watts, profile.watts)) < 0.15).sort((a, b) => a.start - b.start);
  const pauses = profile.blocks.slice(1).map((b, i) => b.from - profile.blocks[i]!.from - profile.blocks[i]!.minutes);
  const longest = (1.4 * Math.max(5, ...pauses) + 5) * MINUTE, run: Block[] = [];
  for (const b of fits.reverse()) {
    if (run.length && run[0]!.start - (b.end ?? b.start) > longest) break;
    run.unshift(b);
  }
  return run;
}

/** The latest run of something that switches on and off: the warming up, and what fits the cycle after it. */
function cycling(all: Block[], raw: Block[], profile: Profile, now: number): { run: Block[]; off: number; busy: boolean } | null {
  const { cycle } = profile, near = (b: Block, watts: number) => similar(b.watts, watts) < 0.15;
  const starts = all.filter((b) => b.phase === profile.phase && (near(b, profile.watts) || (b.end == null && similar(b.rise, profile.rise) < 0.15)) && (b.end ?? now) - b.start >= Math.min(KETTLE, 0.6 * MINUTE * profile.blocks[0]!.minutes));
  const first = starts.at(-1);
  if (!first || !cycle) return null;
  const run = [first], pause = Math.max(8, 3 * cycle.every) * MINUTE;
  for (const b of raw) if (b.phase === profile.phase && first.end != null && b.start >= first.end && b.start - (run.at(-1)!.end ?? now) < pause && near(b, cycle.watts) && (b.end ?? now) - b.start < 5 * MINUTE) run.push(b);
  const last = run.at(-1)!, minutes = ((first.end ?? now) - first.start) / MINUTE, known = profile.blocks[0]!.minutes, times = run.slice(1);
  let off = (similar(first.end == null ? first.rise : first.watts, first.end == null ? profile.rise : profile.watts) / SPREAD.watts) ** 2;
  // a warm oven, or another temperature: the warming up differs a lot
  if (first.end != null || minutes > known) off += Math.min(4, (similar(minutes + 1, known + 1) / SPREAD.minutes) ** 2);
  if (times.length >= 3) off += (similar(middle(times.slice(1).map((b, i) => b.start - times[i]!.start)) / MINUTE + 1, cycle.every + 1) / 0.5) ** 2;
  // it should have come back on by now
  else if (first.end != null && now - last.end! > pause) off += SPREAD.extra ** 2;
  return { run, off, busy: last.end == null || now - last.end < 1.5 * cycle.every * MINUTE + PULSE };
}

/** Which appliance made the latest run of blocks, per appliance with a profile. Several recordings may exist of each. */
export function recognise(blocks: Block[], profiles: Record<string, Profile[]>, now: number, phases: number): Match[] {
  const all = joined(blocks), overlap = (a: Block, b: Block) => a.phase === b.phase && a.start < (b.end ?? now) && b.start < (a.end ?? now);
  const on = (run: Block[]) => { const { end } = run.at(-1)!; return end == null || now - end < PULSE; };
  const found = Object.entries(profiles).flatMap(([id, list]) => {
    const tries = list.filter((p) => p.phases === phases).flatMap((p) => {
      if (p.cycle) {
        const c = cycling(all, blocks, p, now);
        return c ? [{ id, run: c.run, weight: Math.exp(-c.off / 2), busy: c.busy, length: p.length }] : [];
      }
      const run = runOf(all, p);
      const longest = Math.max(0, ...run.map((b) => (b.end ?? now) - b.start));
      if (longest < Math.min(KETTLE, 0.7 * MINUTE * Math.max(...p.blocks.map((b) => b.minutes)))) return [];
      return [{ id, run, weight: Math.exp(-distance(run, p, now) / 2), busy: on(run) || (p.blocks.length > run.length && (now - run[0]!.start) / MINUTE < 1.4 * p.blocks[run.length]!.from + 5), length: p.length }];
    });
    const best = tries.sort((a, b) => b.weight - a.weight)[0];
    return best ? [best] : [];
  });
  return found.filter(({ run }) => now - (run.at(-1)!.end ?? now) < PAST).map(({ id, run, weight, busy, length }) => {
    // only appliances that claim the same blocks compete
    const rivals = found.filter((f) => f.id !== id && f.run.some((b) => run.some((r) => overlap(b, r))));
    return { id, share: weight / (weight + rivals.reduce((n, r) => n + r.weight, 0) + UNKNOWN), since: run[0]!.start, watts: power(run, now), blocks: run, busy: busy || (length != null && now < run[0]!.start + length * MINUTE), heating: on(run), ends: length == null ? null : run[0]!.start + length * MINUTE };
  });
}
