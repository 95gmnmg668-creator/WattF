import { join } from 'node:path';
import { z } from 'zod';
import { binDaysIn, BINS, binNotice, binsBack, type BinDay, type BinKind } from '../shared/bins.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import type { Bins } from '../shared/types.ts';
import { readJson, writeSafely } from './tokens.ts';

const file = z.object({
  days: z.array(z.object({ date: z.string(), kinds: z.array(z.enum(Object.keys(BINS) as [BinKind, ...BinKind[]])).min(1) })),
  /** The collection for which someone said that the bin is outside. */
  out: z.string().nullable(),
  /** The newest collection after which someone brought the bins in. */
  in: z.string().nullable().default(null)
});

/** The days on which the bins are emptied. They tell where someone lives, so they stay in data/. */
export class BinBox {
  private state: z.infer<typeof file> = { days: [], out: null, in: null };
  private path: string | null;

  /** Without a directory nothing is kept, as in the imagined household. */
  constructor(dir: string | null) {
    this.path = dir && join(dir, 'kliko.json');
    const saved = file.safeParse(this.path ? readJson(this.path) : undefined);
    if (saved.success) this.state = saved.data;
  }

  /** Replaces the whole list. A string says why nothing changed. */
  replace(text: string, now: number): string | null {
    const days = binDaysIn(text);
    if (typeof days === 'string') return days;
    if (days.at(-1)!.date < localDate(now)) return 'Alle dagen in deze lijst zijn al voorbij.';
    // whoever hands in the first list already brought in what was emptied before
    this.keep({ ...this.state, days, in: this.state.days.length ? this.state.in : localDate(startOfDay(now, -1) + HOUR) });
    return null;
  }

  forget() { this.keep({ days: [], out: null, in: null }); }

  putOut(date: string) { this.keep({ ...this.state, out: date }); }

  /** An old screen never takes back what was said about a newer day. */
  bringIn(date: string) { if (date > (this.state.in ?? '')) this.keep({ ...this.state, in: date }); }

  status(now: number, days: BinDay[] = this.state.days): Bins {
    const today = localDate(now), ahead = days.filter((d) => d.date >= today), notice = binNotice(days, this.state.out, now);
    // one at a time: what has to go outside tonight cannot wait
    return { count: ahead.length, next: ahead[0] ?? null, until: days.at(-1)?.date ?? null, notice, back: notice ? null : binsBack(days, this.state.in, now) };
  }

  private keep(next: z.infer<typeof file>) {
    if (this.path) writeSafely(this.path, JSON.stringify(next));
    this.state = next;
  }
}
