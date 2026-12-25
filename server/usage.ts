import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { DeviceDay } from '../shared/recap.ts';
import type { Match } from '../shared/recognise.ts';
import { HOUR, localDate, localHour, startOfDay } from '../shared/time.ts';
import type { Device, Kind } from '../shared/types.ts';
import { readJson, writeSafely } from './tokens.ts';

const MINUTE = 60_000, QUARTER = HOUR / 4;
/** After a longer silence nobody knows whether something stayed on. The dishwasher answers every 4 minutes. */
const HOLE = 10 * MINUTE;
/** As long as the detail of the meter. */
const DAYS = 35;
/** Followed for less than this part of the day, the hours are a minimum. */
const WHOLE = 0.95;
/** Daikin closes a day some time after midnight. Until then its "yesterday" is still the day before. */
const DAIKIN_CLOSED = 2;
/** A run that ended longer ago is no longer in doubt: what happens after it says nothing about it. */
const SETTLED = 2 * HOUR;
/** For these, how long they were on says something. The others switch on and off by themselves. */
const TIMED = new Set<Kind>(['lights', 'tv', 'oldtv', 'console', 'computer']);

const kwh = z.record(z.string(), z.number());
const run = z.object({ start: z.number(), end: z.number(), kwh, /** Seen starting, and seen ending. */ begun: z.boolean(), done: z.boolean() });
const entry = z.object({ kwh, seen: z.number(), on: z.number(), rooms: z.record(z.string(), z.object({ name: z.string(), on: z.number() })), runs: z.array(run), told: z.array(z.number().nullable()).nullable() });
const file = z.object({ devices: z.record(z.string(), entry) });
type Entry = z.infer<typeof entry>;
type Run = z.infer<typeof run>;

const isOn = (d: Device) => d.report.activity === 'on' || d.report.activity === 'running';

/** Shares energy over the quarters it was used in. */
function spread(to: Record<string, number>, from: number, until: number, watts: number) {
  for (let start = Math.floor(from / QUARTER) * QUARTER; start < until; start += QUARTER) {
    to[start] = (to[start] ?? 0) + ((Math.min(until, start + QUARTER) - Math.max(from, start)) / HOUR) * (watts / 1000);
  }
}

/** What each device did, one small file per local day. Only what WattF saw: a hole stays a hole. */
export class Usage {
  private days = new Map<string, Record<string, Entry>>();
  private before = new Map<string, Device>();
  private dirty = new Set<string>();
  private dir: string;
  private cleaned = '';
  /** Runs that the meter showed since WattF started, which may still turn out to be something else. */
  private guessed = new Set<Run>();

  constructor(dir: string) { this.dir = join(dir, 'usage'); }

  private day(date: string) {
    let day = this.days.get(date);
    if (!day) {
      const saved = file.safeParse(readJson(join(this.dir, `${date}.json`)));
      day = saved.success ? saved.data.devices : {};
      this.days.set(date, day);
    }
    return day;
  }

  private entry(date: string, id: string): Entry {
    this.dirty.add(date);
    return (this.day(date)[id] ??= { kwh: {}, seen: 0, on: 0, rooms: {}, runs: [], told: null });
  }

  /** One answer of a device. `usual` is what a run takes, for a machine that only tells that it is running. */
  add(d: Device, usual?: { kwh: number; hours: number }) {
    const { id, kind, seen: now, report } = d, last = this.before.get(id);
    if (now == null || kind === 'grid' || kind === 'solar') return;
    this.before.set(id, d);
    if (report.yesterday && localHour(now) >= DAIKIN_CLOSED) this.entry(localDate(startOfDay(now, -1) + 12 * HOUR), id).told = report.yesterday;
    const from = last?.seen ?? now, followed = now > from && now - from <= HOLE;
    if (usual && !report.power) this.machine(d, usual, followed && !!last && last.report.activity !== 'running');
    if (!followed) return;
    // what it did since the last answer, on both sides of midnight
    const midnight = startOfDay(now);
    for (const [a, b] of from < midnight ? [[from, midnight], [midnight, now]] as const : [[from, now]] as const) {
      const e = this.entry(localDate(a), id);
      e.seen += b - a;
      // outside the house a lamp is meant to be on all night
      const rooms = (last!.report.rooms ?? []).filter((r) => r.on && !last!.report.groups?.some((g) => g.id === r.id && g.outside));
      if (kind === 'lights' ? rooms.length : isOn(last!)) e.on += b - a;
      for (const r of rooms) e.rooms[r.id] = { name: r.name, on: (e.rooms[r.id]?.on ?? 0) + b - a };
      const watts = last!.report.power?.value;
      if (watts != null && watts > 0) spread(e.kwh, a, b, watts);
    }
  }

  private machine({ id, seen, report }: Device, usual: { kwh: number; hours: number }, begun: boolean) {
    const now = seen!, open = this.recent(id, now).at(-1);
    if (report.activity === 'running') {
      if (open && !open.done && now - open.start < Math.max(5, usual.hours + 2) * HOUR) open.end = now;
      else this.entry(localDate(now), id).runs.push({ start: now, end: now, kwh: {}, begun, done: false });
    } else if (open && !open.done) open.done = true;
    else return;
    const now2 = this.recent(id, now).at(-1)!, took = (now2.end - now2.start) / HOUR;
    // stopped halfway: only when WattF saw both ends
    const part = now2.done && now2.begun && now - now2.end <= HOLE ? Math.min(1, took / (0.75 * usual.hours)) : 1, long = Math.max(usual.hours * part, took, 0.05);
    now2.kwh = {};
    spread(now2.kwh, now2.start, now2.start + long * HOUR, (usual.kwh * part * 1000) / long);
    this.dirty.add(localDate(now2.start));
  }

  /** Runs that began today or yesterday. */
  private recent(id: string, now: number): Run[] { return [localDate(startOfDay(now, -1) + 12 * HOUR), localDate(now)].flatMap((date) => this.day(date)[id]?.runs ?? []); }

  /** What the meter shows of appliances without a link. Only what is likely enough counts. */
  recognised(matches: Match[], now: number) {
    for (const r of this.guessed) {
      if (now - r.end > SETTLED) { this.guessed.delete(r); continue; }
      const date = localDate(r.start), found = Object.entries(this.day(date)).find(([, e]) => e.runs.includes(r));
      if (!found || matches.some((m) => m.id === found[0] && m.share >= 0.8)) continue;
      found[1].runs = found[1].runs.filter((x) => x !== r);
      this.guessed.delete(r);
      this.dirty.add(date);
    }
    for (const m of matches) {
      if (m.share < 0.8) continue;
      const end = m.blocks.at(-1)!.end ?? now, same = this.recent(m.id, now).find((r) => m.since <= r.end && r.start <= end);
      const r: Run = same ?? { start: m.since, end, kwh: {}, begun: true, done: false };
      if (!same) this.entry(localDate(m.since), m.id).runs.push(r);
      if (!same) this.guessed.add(r);
      if (same && same.end === end && same.done) continue;
      const taken: Record<string, number> = {};
      for (const b of m.blocks) spread(taken, b.start, b.end ?? now, b.watts);
      const total = (k: Record<string, number>) => Object.values(k).reduce((a, b) => a + b, 0);
      // after a restart only the last part is known, and that must not replace the whole
      if (same && !this.guessed.has(same) && total(taken) <= total(same.kwh)) continue;
      Object.assign(r, { end, done: !m.heating, kwh: taken });
      this.dirty.add(localDate(r.start));
    }
  }

  /** Everything known about the day that began at `from`. */
  of(from: number, devices: Pick<Device, 'id' | 'kind' | 'name'>[], names: Record<string, string>): DeviceDay[] {
    const until = startOfDay(from + 12 * HOUR, 1), day = this.day(localDate(from)), before = this.day(localDate(from - 12 * HOUR));
    return devices.flatMap(({ id, kind, name }): DeviceDay[] => {
      const e = day[id], runs = [...(before[id]?.runs ?? []), ...(e?.runs ?? [])], sum = new Map<number, number>();
      const add = (all: Record<string, number>) => { for (const [at, n] of Object.entries(all)) if (Number(at) >= from && Number(at) < until) sum.set(Number(at), (sum.get(Number(at)) ?? 0) + n); };
      if (e?.told) e.told.forEach((n, i) => {
        // the hours on the clock, also on a day of 23 or 25 hours
        const quarters: Record<string, number> = {};
        for (let at = from; at < until; at += QUARTER) if (Math.floor(localHour(at) / 2) === i) quarters[at] = 0;
        const count = Object.keys(quarters).length;
        if (n && count) { for (const at of Object.keys(quarters)) quarters[at] = n / count; add(quarters); }
      });
      else { if (e) add(e.kwh); for (const r of runs) add(r.kwh); }
      if (!sum.size) return [];
      const timed = TIMED.has(kind), least = timed && (e?.seen ?? 0) < WHOLE * (until - from), hours = timed && e ? e.on / HOUR : null;
      const long = !timed || !e ? [] : kind === 'lights' ? Object.entries(e.rooms).map(([room, r]) => ({ name: names[room]?.trim() || r.name, hours: r.on / HOUR })) : [{ name, hours: e.on / HOUR }];
      // standing by is not being on
      if (timed && !e?.on) return [];
      // a run that began the evening before belongs to that day
      return [{ id, kind, name: kind === 'lights' ? 'Lampen' : name, kwh: sum, hours, runs: e?.runs.length || null, least, long }];
    });
  }

  save(now: number) {
    for (const date of this.dirty) writeSafely(join(this.dir, `${date}.json`), JSON.stringify({ devices: this.day(date) }));
    this.dirty.clear();
    const today = localDate(now);
    if (today === this.cleaned) return;
    this.cleaned = today;
    const oldest = localDate(startOfDay(now, -DAYS));
    let names: string[] = [];
    try { names = readdirSync(this.dir); } catch { /* nothing kept yet */ }
    for (const name of names) if (/^\d{4}-\d\d-\d\d\.json$/.test(name) && name < `${oldest}.json`) rmSync(join(this.dir, name));
    for (const date of this.days.keys()) if (date < localDate(startOfDay(now, -2))) this.days.delete(date);
  }
}
