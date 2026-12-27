import { join } from 'node:path';
import { z } from 'zod';
import { LONGEST, type Tasks } from '../shared/tasks.ts';
import { localDate } from '../shared/time.ts';
import { readJson, writeSafely } from './tokens.ts';

const MOST = 50;
/** A ticked task stays this long, for whoever touched the wrong one. */
const BACK = 8000;

const file = z.object({
  /** The last number given out, so that an old tap never hits a new task. */
  last: z.number().int(),
  list: z.array(z.object({ id: z.number().int(), text: z.string().min(1).max(LONGEST), from: z.string().nullable(), done: z.number().nullable() }))
});

/** What the family must not forget. It stays in data/. A task that nobody ticks stays on the screen, also after its day. */
export class TaskBox {
  private state: z.infer<typeof file> = { last: 0, list: [] };
  private path: string | null;

  /** Without a directory nothing is kept, as in the imagined household. */
  constructor(dir: string | null) {
    this.path = dir && join(dir, 'taken.json');
    const saved = file.safeParse(this.path ? readJson(this.path) : undefined);
    if (saved.success) this.state = saved.data;
  }

  /** false when there is no room left; then nothing is added. */
  add(texts: string[], from: string | null, now: number): boolean {
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    // said twice is still one task, on the day that was said last
    const others = this.open(now).filter((t) => t.done == null && !texts.some((x) => same(x, t.text)));
    if (others.length + texts.length > MOST) return false;
    let { last } = this.state;
    this.keep({ list: [...others, ...texts.map((text) => ({ id: ++last, text, from, done: null }))], last });
    return true;
  }

  /** Ticks a task, or takes that back. A task that is gone already changes nothing. */
  tick(id: number, done: boolean, now: number) {
    const list = this.open(now);
    if (list.some((t) => t.id === id && (t.done != null) !== done)) this.keep({ ...this.state, list: list.map((t) => (t.id === id ? { ...t, done: done ? now : null } : t)) });
  }

  status(now: number): Tasks {
    const today = localDate(now), open = this.open(now).map((t) => ({ ...t, done: t.done != null }));
    return { due: open.filter((t) => !t.from || t.from <= today).reverse(), later: open.filter((t) => t.from && t.from > today).sort((a, b) => a.from!.localeCompare(b.from!)) };
  }

  private open(now: number) { return this.state.list.filter((t) => t.done == null || Math.abs(now - t.done) < BACK); }

  private keep(next: z.infer<typeof file>) {
    if (this.path) writeSafely(this.path, JSON.stringify(next));
    this.state = next;
  }
}
