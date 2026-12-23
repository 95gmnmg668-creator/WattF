import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { Blocks, joined, profileOf, recognise, type Match, type Profile } from '../shared/recognise.ts';
import type { Kind, Recognition } from '../shared/types.ts';
import type { DeviceConfig } from './config.ts';
import { readJson, writeSafely } from './tokens.ts';

const MINUTE = 60_000;
/** These heat with a fixed power, which stands out on the meter. */
const LEARNABLE = new Set<Kind>(['washer', 'dryer', 'dishwasher', 'oven', 'other']);
/** A recording ends by itself: nothing happened, nothing more came, or it simply takes too long. */
const NO_START = 45 * MINUTE, QUIET = 90 * MINUTE, TOO_LONG = 4 * 60 * MINUTE;
const KEEP = 5;

const profile = z.object({ phase: z.number(), phases: z.number(), rise: z.number(), watts: z.number(), blocks: z.array(z.object({ from: z.number(), minutes: z.number() })).min(1), mixed: z.boolean(), cycle: z.object({ watts: z.number(), on: z.number(), every: z.number() }).optional(), length: z.number().optional() });
const saved = z.record(z.string(), z.array(profile));

interface Recording { device: string; from: number | null; readings: { at: number; watts: number[] }[] }

/** Records one run of an appliance from the grid meter and recognises it later. Everything stays in the data folder. */
export class Recogniser {
  recording: Recording | null = null;
  private blocks = new Blocks();
  private profiles: Record<string, Profile[]>;
  private results = new Map<string, Recognition['result']>();
  private phases = 0;
  private last = 0;
  private dir: string;
  private known: Set<string>;

  constructor(dir: string, devices: DeviceConfig[]) {
    this.dir = join(dir, 'recognise');
    // a linked appliance tells for itself whether it is on, so an older recording of it does not count either
    this.known = new Set(devices.filter((d) => LEARNABLE.has(d.kind) && !d.link).map((d) => d.id));
    const found = saved.safeParse(readJson(join(this.dir, 'profiles.json')));
    this.profiles = found.success ? found.data : {};
  }

  /** One reading of the meter: watts per phase, or only the total. */
  add(at: number, watts: number[]) {
    this.blocks.add(at, watts);
    this.phases = watts.length;
    this.last = at;
    const r = this.recording;
    if (!r) return;
    r.from ??= at;
    r.readings.push({ at, watts });
    const own = this.own(), since = at - r.from, busy = own.some((b) => b.end == null);
    const quiet = own.length > 0 && !busy && at - Math.max(...own.map((b) => b.end!)) > QUIET;
    if ((!own.length && since > NO_START) || quiet || since > TOO_LONG) this.finish(r.device, false);
  }

  private own() { const from = this.recording?.from; return from == null ? [] : this.blocks.list.filter((b) => b.start >= from); }

  /** false when it cannot be done now, as for every action here. */
  start(device: string): boolean {
    if (this.recording || !this.learns(device)) return false;
    this.results.delete(device);
    this.recording = { device, from: null, readings: [] };
    return true;
  }

  cancel(device: string): boolean {
    if (this.recording?.device !== device) return false;
    this.recording = null;
    return true;
  }

  /** `told`: someone says that it is done now. Otherwise nobody knows when it was. */
  finish(device: string, told = true): boolean {
    const r = this.recording;
    if (r?.device !== device) return false;
    const own = this.own(), made = profileOf(own, this.phases, this.last), first = made && joined(own).find((b) => b.phase === made.phase && b.rise === made.rise);
    // the oven is done when someone wants it to be
    if (made && first && told && !made.cycle) made.length = (this.last - first.start) / MINUTE;
    this.recording = null;
    this.results.set(device, !made ? 'nothing' : made.mixed ? 'mixed' : 'learned');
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
    this.save(() => {
      writeSafely(join(this.dir, 'profiles.json'), JSON.stringify(rest));
      for (const name of readdirSync(this.dir)) if (name.startsWith(`${device}-`) && /-\d+\.json$/.test(name)) rmSync(join(this.dir, name));
    });
    return true;
  }

  private save(work: () => void) {
    // a full disk must not stop the screen
    try { work(); } catch (e) { console.warn(`Opname bewaren lukt niet: ${e instanceof Error ? e.message : String(e)}`); }
  }

  /** Whether this appliance can be learned: it heats, and it has no link of its own. */
  learns(device: string): boolean { return this.known.has(device); }

  matches(now: number): Match[] {
    const candidates = Object.fromEntries(Object.entries(this.profiles).filter(([id]) => this.known.has(id)));
    return recognise(this.blocks.list, candidates, now, this.phases).filter((m) => m.share >= 0.5);
  }

  status(device: string): Omit<Recognition, 'guess'> {
    const mine = this.recording?.device === device, first = mine ? this.own()[0] : undefined;
    return { recordings: this.profiles[device]?.length ?? 0, recording: mine ? { begun: first?.start ?? null } : null, result: this.results.get(device) ?? null };
  }
}
