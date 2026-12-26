import { join } from 'node:path';
import { z } from 'zod';
import { HOUR, localDate, localHour, startOfDay } from '../shared/time.ts';
import { readJson, writeSafely } from './tokens.ts';

export const QUARTER = HOUR / 4;

/** Energy in one quarter of an hour, in kWh. `gap` marks quarters that were filled in after an interruption. */
const quarter = z.object({ start: z.number(), imported: z.number(), exported: z.number(), sun: z.number().nullable(), gap: z.boolean() });
export type Quarter = z.infer<typeof quarter>;
const file = z.object({ quarters: z.array(quarter) });
const counterSchema = z.object({ at: z.number(), imported: z.number(), exported: z.number(), sun: z.number().nullable() });
export type Counters = z.infer<typeof counterSchema>;

/**
 * Turns the lifetime counters of the meters into energy per quarter, one file per local day.
 * Counters keep running while WattF is off, so nothing is lost, only the moment is less certain.
 */
export class History {
  private days = new Map<string, Map<number, Quarter>>();
  private last: Counters | undefined;
  private dirty = new Set<string>();
  /** What the panels gave, for quarters that the meter still has to tell about. */
  private shone = new Map<number, number>();
  private dir: string;

  constructor(dir: string) {
    this.dir = join(dir, 'history');
    const saved = counterSchema.safeParse(readJson(join(this.dir, 'last.json')));
    if (saved.success) this.last = saved.data;
  }

  private day(date: string) {
    let day = this.days.get(date);
    if (!day) {
      const saved = file.safeParse(readJson(join(this.dir, `${date}.json`)));
      day = new Map(saved.success ? saved.data.quarters.map((q) => [q.start, q]) : []);
      this.days.set(date, day);
    }
    return day;
  }

  add(now: Counters) {
    const before = this.last;
    this.last = now;
    if (!before || now.at <= before.at) return;
    const imported = now.imported - before.imported, exported = now.exported - before.exported;
    // a replaced meter or an impossible jump: start again from here
    if (imported < 0 || exported < 0 || imported + exported > 25 * ((now.at - before.at) / HOUR + 0.1)) return;
    const sun = now.sun != null && before.sun != null && now.sun >= before.sun ? now.sun - before.sun : null;
    const length = now.at - before.at, gap = length > QUARTER;
    for (let start = Math.floor(before.at / QUARTER) * QUARTER; start < now.at; start += QUARTER) {
      const share = (Math.min(now.at, start + QUARTER) - Math.max(before.at, start)) / length;
      const date = localDate(start), day = this.day(date), q = day.get(start) ?? { start, imported: 0, exported: 0, sun: this.shone.get(start) ?? null, gap: false };
      q.imported += imported * share;
      q.exported += exported * share;
      if (sun != null) q.sun = (q.sun ?? 0) + sun * share;
      q.gap ||= gap;
      day.set(start, q);
      this.dirty.add(date);
    }
  }

  /** For panels that tell afterwards what they gave in each quarter. A quarter without a reading of the meter stays unknown. */
  shine(quarters: { start: number; kwh: number }[]) {
    this.shone = new Map(quarters.map((q) => [q.start, q.kwh]));
    for (const { start, kwh } of quarters) {
      const date = localDate(start), q = this.day(date).get(start);
      if (!q || q.sun === kwh) continue;
      q.sun = kwh;
      this.dirty.add(date);
    }
  }

  save() {
    if (!this.last) return;
    for (const date of this.dirty) writeSafely(join(this.dir, `${date}.json`), JSON.stringify({ quarters: [...this.day(date).values()] }));
    this.dirty.clear();
    writeSafely(join(this.dir, 'last.json'), JSON.stringify(this.last));
  }

  quarters(date: string): Quarter[] { return [...this.day(date).values()].sort((a, b) => a.start - b.start); }

  /**
   * Average kW per hour of the day over the past days; null for hours without enough measurements.
   * With `gross` it is the use inside the house, which needs the solar reading. Otherwise it is what passes the meter.
   */
  pattern(now: number, gross = false, days = 14): (number | null)[] {
    const sum = Array<number>(24).fill(0), count = Array<number>(24).fill(0);
    for (let d = 1; d <= days; d++) {
      for (const q of this.quarters(localDate(startOfDay(now, -d) + 12 * HOUR))) {
        if (q.gap || (gross && q.sun == null)) continue;
        const hour = Math.floor(localHour(q.start));
        sum[hour]! += (q.imported - q.exported + (gross ? q.sun! : 0)) * 4;
        count[hour]!++;
      }
    }
    return sum.map((s, h) => (count[h]! >= 12 ? s / count[h]! : null));
  }
}
