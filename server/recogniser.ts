import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { complain } from './complain.ts';
import { ALONE, Blocks, joined, ownBlocks, profileOf, recognise, type Match, type Profile } from '../shared/recognise.ts';
import { Measuring } from '../shared/measure.ts';
import type { Kind, Recognition, Trace } from '../shared/types.ts';
import type { DeviceConfig } from './config.ts';
import { readJson, writeSafely } from './tokens.ts';

const MINUTE = 60_000;
/** These heat with a fixed power, which stands out on the meter. */
const LEARNABLE = new Set<Kind>(['washer', 'dryer', 'dishwasher', 'oven', 'other']);
/** A recording ends by itself: nothing happened, nothing more came, or it simply takes too long. */
const NO_START = 45 * MINUTE, QUIET = 90 * MINUTE, TOO_LONG = 4 * 60 * MINUTE;
const KEEP = 5;
/** From here on a longer recording hardly helps. A washer and a dishwasher heat in several parts. See docs/herkennen.md. */
const ENOUGH: Partial<Record<Kind, number>> = { washer: 40 * MINUTE, dishwasher: 40 * MINUTE }, ENOUGH_FOR_MOST = 20 * MINUTE;
/** The screen also shows the meter from just before a recording, so that the step stands out. */
const BEFORE = 2 * MINUTE;
const POINTS = 150;

const profile = z.object({ phase: z.number(), phases: z.number(), rise: z.number(), watts: z.number(), blocks: z.array(z.object({ from: z.number(), minutes: z.number() })).min(1), mixed: z.boolean(), cycle: z.object({ watts: z.number(), on: z.number(), every: z.number() }).optional(), length: z.number().optional() });
const saved = z.record(z.string(), z.array(profile));

interface Sample { at: number; watts: number[] }
interface Recording { device: string; from: number | null; before: Sample[]; readings: Sample[]; /** What it takes, as soon as that is known. */ watts: number | null }

/** Records one run of an appliance from the grid meter and recognises it later. Everything stays in the data folder. */
export class Recogniser {
  recording: Recording | null = null;
  private blocks = new Blocks();
  private profiles: Record<string, Profile[]>;
  private results = new Map<string, Recognition['result']>();
  private phases = 0;
  private last = 0;
  private dir: string;
  private known: Map<string, Kind>;
  private recent: Sample[] = [];
  private traces = new Map<string, Trace>();
  private measuring = new Measuring();
  /** Called with what an appliance that someone added by name takes. */
  measured: (device: string, watts: number) => void = () => {};

  constructor(dir: string, devices: DeviceConfig[]) {
    this.dir = join(dir, 'recognise');
    // a linked appliance tells for itself whether it is on, so an older recording of it does not count either
    this.known = new Map(devices.filter((d) => LEARNABLE.has(d.kind) && !d.link).map((d) => [d.id, d.kind]));
    const found = saved.safeParse(readJson(join(this.dir, 'profiles.json')));
    this.profiles = found.success ? found.data : {};
  }

  /** One reading of the meter: watts per phase, or only the total. */
  add(at: number, watts: number[]) {
    this.blocks.add(at, watts);
    this.measuring.add(at, watts);
    this.phases = watts.length;
    this.last = at;
    this.recent = [...this.recent.filter((x) => x.at < at && at - x.at < BEFORE), { at, watts }];
    const r = this.recording;
    if (!r) return;
    r.from ??= at;
    r.readings.push({ at, watts });
    const own = this.own(), since = at - r.from, busy = own.some((b) => b.end == null);
    if (this.known.get(r.device) === 'other' && this.measure(r)) return;
    const quiet = own.length > 0 && !busy && at - Math.max(...own.map((b) => b.end!)) > QUIET;
    if ((!own.length && since > NO_START) || quiet || since > TOO_LONG) this.finish(r.device, false);
  }

  /** Only for something that someone added by name. true when that was all there is to it: off again, and too small or too short to recognise later. */
  private measure(r: Recording): boolean {
    const heats = ownBlocks(this.own(), this.last), seen = this.measuring.result(r.from!);
    if (heats.length) {
      // later other things may come on as well
      if (this.last - heats[0]!.start < ALONE) r.watts = seen && seen.watts >= heats[0]!.watts * 0.85 && Math.abs(seen.from - heats[0]!.start) < MINUTE ? seen.watts : heats[0]!.watts;
      return false;
    }
    if (!seen?.sure) return false;
    r.watts = seen.watts;
    this.traces.set(r.device, { ...this.trace(r), heats: [{ from: seen.from, to: seen.to! }], watts: seen.watts });
    this.recording = null;
    this.results.set(r.device, 'measured');
    this.save(() => this.measured(r.device, seen.watts));
    return true;
  }

  /** Someone added an appliance by name, or took it away. */
  knows(device: string) { this.known.set(device, 'other'); }

  drop(device: string) {
    this.cancel(device);
    this.forget(device);
    this.known.delete(device);
    this.results.delete(device);
    this.traces.delete(device);
  }

  private own() { const from = this.recording?.from; return from == null ? [] : this.blocks.list.filter((b) => b.start >= from); }

  /** false when it cannot be done now, as for every action here. */
  start(device: string): boolean {
    if (this.recording || !this.learns(device)) return false;
    this.results.delete(device);
    this.traces.delete(device);
    this.recording = { device, from: null, before: this.recent, readings: [], watts: null };
    return true;
  }

  cancel(device: string): boolean {
    if (this.recording?.device !== device) return false;
    this.recording = null;
    return true;
  }

  /** Someone has read how it ended. */
  seen(device: string): boolean { return this.results.delete(device); }

  /** Keeps what was seen so far, while the appliance itself goes on. */
  stop(device: string): boolean { return this.finish(device, false); }

  /** `told`: someone says that it is done now. Otherwise nobody knows when it was. */
  finish(device: string, told = true): boolean {
    const r = this.recording;
    if (r?.device !== device) return false;
    const own = this.own(), made = profileOf(own, this.phases, this.last), first = made && joined(own).find((b) => b.phase === made.phase && b.rise === made.rise);
    // the oven is done when someone wants it to be
    if (made && first && told && !made.cycle) made.length = (this.last - first.start) / MINUTE;
    if (made) this.traces.set(device, this.trace(r));
    this.recording = null;
    if (r.watts != null) this.save(() => this.measured(device, r.watts!));
    this.results.set(device, !made ? (r.watts != null ? 'measured' : 'nothing') : made.mixed ? 'mixed' : 'learned');
    if (!made) return true;
    // a clean recording replaces the doubtful ones
    const before = (this.profiles[device] ?? []).filter((p) => made.mixed || !p.mixed);
    this.profiles = { ...this.profiles, [device]: [...before, made].slice(-KEEP) };
    this.save(() => {
      writeSafely(join(this.dir, 'profiles.json'), JSON.stringify(this.profiles));
      // the readings themselves too, so that a better method can learn from them without another run
      writeSafely(join(this.dir, `${device}-${r.from}.json`), JSON.stringify(r.readings));
    });
    return true;
  }

  forget(device: string): boolean {
    if (this.recording?.device === device || !this.profiles[device]) return false;
    const { [device]: gone, ...rest } = this.profiles;
    void gone;
    this.profiles = rest;
    this.results.delete(device);
    this.traces.delete(device);
    this.save(() => {
      writeSafely(join(this.dir, 'profiles.json'), JSON.stringify(rest));
      for (const name of readdirSync(this.dir)) if (name.startsWith(device) && /^-\d+\.json$/.test(name.slice(device.length))) rmSync(join(this.dir, name));
    });
    return true;
  }

  private save(work: () => void) {
    // a full disk must not stop the screen
    try { work(); } catch (e) { complain('Opname bewaren lukt niet', e); }
  }

  /** Whether this appliance can be learned: it heats, and it has no link of its own. */
  learns(device: string): boolean { return this.known.has(device); }

  matches(now: number): Match[] {
    const candidates = Object.fromEntries(Object.entries(this.profiles).filter(([id]) => this.known.has(id)));
    return recognise(this.blocks.list, candidates, now, this.phases).filter((m) => m.share >= 0.5);
  }

  private trace(r: Recording): Trace {
    const own = ownBlocks(this.own(), this.last), all = [...r.before, ...r.readings], per = Math.ceil(all.length / POINTS);
    const line = Array.from({ length: Math.ceil(all.length / per) || 0 }, (_, i) => {
      const part = all.slice(i * per, (i + 1) * per).map((x) => ({ at: x.at, watts: x.watts.reduce((a, b) => a + b, 0) }));
      // the last point is what the meter says now
      return (i + 1) * per >= all.length ? part.at(-1)! : part.reduce((a, b) => (b.watts > a.watts ? b : a));
    });
    return { line, heats: own.map((b) => ({ from: b.start, to: b.end ?? this.last })), watts: own.length ? own[0]!.watts : null };
  }

  private progress(r: Recording): Recognition['recording'] {
    const blocks = this.own(), own = ownBlocks(blocks, this.last), begun = own[0]?.start ?? null, long = begun == null ? 0 : this.last - begun;
    const stage = begun == null ? 'waiting' : long < ALONE ? 'alone' : long < (ENOUGH[this.known.get(r.device)!] ?? ENOUGH_FOR_MOST) ? 'free' : 'enough';
    const seen = this.known.get(r.device) === 'other' && r.from != null ? this.measuring.result(r.from) : null, watts = begun == null ? seen?.watts : r.watts;
    return { ...this.trace(r), ...(watts != null && { watts }), begun, stage, freeAt: begun == null ? null : begun + ALONE, heating: own.some((b) => b.end == null), doubt: profileOf(blocks, this.phases, this.last)?.mixed ?? false, measuring: this.known.get(r.device) === 'other' ? { ready: this.measuring.ready, seen: seen && { watts: seen.watts, off: seen.to != null } } : null };
  }

  status(device: string): Omit<Recognition, 'guess'> {
    const r = this.recording?.device === device ? this.recording : null;
    return { recordings: this.profiles[device]?.length ?? 0, recording: r && this.progress(r), result: this.results.get(device) ?? null, last: this.traces.get(device) ?? null };
  }
}
