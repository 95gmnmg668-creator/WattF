import { join } from 'node:path';
import { z } from 'zod';
import { readJson, writeSafely } from './tokens.ts';

const file = z.object({ since: z.number(), entries: z.array(z.object({ at: z.number(), id: z.string(), amount: z.number() })) });
export type Saving = z.infer<typeof file>['entries'][number];

/** What following tips has saved, in euros. Only tips that WattF saw being followed end up here. */
export class Savings {
  since: number;
  private entries: Saving[] = [];
  private path: string | null;

  /** Without a directory nothing is kept, as in the example home. */
  constructor(dir: string | null, now: number) {
    this.path = dir && join(dir, 'savings.json');
    const saved = file.safeParse(this.path ? readJson(this.path) : undefined);
    this.since = saved.success ? saved.data.since : now;
    if (saved.success) this.entries = saved.data.entries;
    else this.save();
  }

  add(entry: Saving) {
    this.entries.push(entry);
    this.save();
  }

  clear() { this.entries = []; }

  between(from: number, to: number) { return this.entries.reduce((sum, e) => (e.at >= from && e.at <= to ? sum + e.amount : sum), 0); }

  private save() {
    // a full disk must not stop the screen
    try { if (this.path) writeSafely(this.path, JSON.stringify({ since: this.since, entries: this.entries })); } catch (e) { console.warn(`Besparing bewaren lukt niet: ${e instanceof Error ? e.message : String(e)}`); }
  }
}
