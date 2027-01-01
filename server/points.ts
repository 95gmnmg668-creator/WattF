import { join } from 'node:path';
import { z } from 'zod';
import { CHORES, pointsOf, type Chore, type Points } from '../shared/points.ts';
import { readJson, writeSafely } from './tokens.ts';

/** Years of chores. The oldest go first. */
const MOST = 5000;

const file = z.object({
  /** The last number given out, so that an old tap never takes away a new point. */
  last: z.number().int(),
  list: z.array(z.object({ id: z.number().int(), name: z.string(), chore: z.enum(CHORES), at: z.number(), day: z.string().optional() }))
});

/** Who did which chore. It has names in it, so it stays in data/. */
export class PointBox {
  private state: z.infer<typeof file> = { last: 0, list: [] };
  private path: string | null;

  /** Without a directory nothing is kept, as in the imagined household. */
  constructor(dir: string | null) {
    this.path = dir && join(dir, 'punten.json');
    const saved = file.safeParse(this.path ? readJson(this.path) : undefined);
    if (saved.success) this.state = saved.data;
  }

  give(name: string, chore: Chore, at: number, day?: string) {
    const id = this.state.last + 1;
    this.keep({ last: id, list: [...this.state.list, { id, name, chore, at, ...(day && { day }) }].slice(-MOST) });
  }

  take(id: number) {
    if (this.state.list.some((p) => p.id === id)) this.keep({ ...this.state, list: this.state.list.filter((p) => p.id !== id) });
  }

  /** Someone corrected one name in the list of the household: the points go along. */
  renamed(before: string[], after: string[]) {
    if (before.length !== after.length) return;
    const changed = before.flatMap((name, i) => (name === after[i] ? [] : [[name, after[i]!] as const]));
    if (changed.length !== 1) return;
    const [from, to] = changed[0]!;
    if (after.includes(from) || before.includes(to) || !this.state.list.some((p) => p.name === from)) return;
    this.keep({ ...this.state, list: this.state.list.map((p) => (p.name === from ? { ...p, name: to } : p)) });
  }

  status(names: string[], now: number): Points { return pointsOf(this.state.list, names, now); }

  private keep(next: z.infer<typeof file>) {
    if (this.path) writeSafely(this.path, JSON.stringify(next));
    this.state = next;
  }
}
