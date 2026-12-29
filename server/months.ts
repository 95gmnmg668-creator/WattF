import { join } from 'node:path';
import { z } from 'zod';
import { HOUR, localDate } from '../shared/time.ts';
import type { Device, Use } from '../shared/types.ts';
import { readJson, writeSafely } from './tokens.ts';

/** kWh per month, such as "2026-11", for each thing a device does. */
const kept = z.record(z.string(), z.partialRecord(z.enum(['heating', 'cooling']), z.record(z.string(), z.number())));
const file = z.object({ devices: kept });

const nameOf = (year: number, month: number) => `${year}-${String(month + 1).padStart(2, '0')}`;

/**
 * What each Daikin device used per month, to compare a winter with the one before. Daikin only tells about this year and
 * last year, so what drops out there has to stay here. One small file that is never cleared.
 */
export class Months {
  private devices: z.infer<typeof kept>;
  private path: string;
  private dirty = false;

  constructor(dir: string) {
    this.path = join(dir, 'months.json');
    const saved = file.safeParse(readJson(this.path));
    this.devices = saved.success ? saved.data.devices : {};
  }

  add({ id, seen, report }: Device) {
    if (seen == null || !report.months) return;
    const today = localDate(seen), year = Number(today.slice(0, 4)), current = Number(today.slice(5, 7)) + 11, uses = Object.entries(report.months) as [Use, (number | null)[]][];
    // the answer does not say which year it is about, and around New Year Daikin may be a little early or late
    if (localDate(seen + HOUR).slice(0, 4) !== String(year) || uses.some(([, months]) => months.some((kwh, i) => i > current && kwh))) return;
    for (const [use, months] of uses) {
      months.forEach((kwh, i) => {
        if (kwh == null || i > current) return;
        const all = ((this.devices[id] ??= {})[use] ??= {}), month = nameOf(year - 1 + Math.floor(i / 12), i % 12), before = all[month];
        // a device that was linked again starts at zero, and that does not undo what it used
        if (before === kwh || (before && !kwh)) return;
        all[month] = kwh;
        this.dirty = true;
      });
    }
  }

  /** kWh of heating per month, such as "2026-11". */
  heating(id: string): Record<string, number> { return this.devices[id]?.heating ?? {}; }

  /** The first month with any use, or null when nothing is known. */
  since(id: string): string | null {
    return Object.values(this.devices[id] ?? {}).flatMap((all) => Object.entries(all).flatMap(([month, kwh]) => (kwh > 0 ? [month] : []))).sort()[0] ?? null;
  }

  save() {
    if (!this.dirty) return;
    writeSafely(this.path, JSON.stringify({ devices: this.devices }));
    this.dirty = false;
  }
}
