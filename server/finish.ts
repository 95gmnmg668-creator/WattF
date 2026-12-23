import { join } from 'node:path';
import { z } from 'zod';
import type { Device, Finish } from '../shared/types.ts';
import { readJson, writeSafely } from './tokens.ts';

const MINUTE = 60_000;
/** Drying takes a little shorter or longer than the machine said. Ending much earlier means that someone stopped it. */
const EARLY = 15 * MINUTE;
/** How long after the expected end a silent machine counts as done. */
const SILENT = 10 * MINUTE;
/** Nobody looked for this long, so the dishes may well be out already. */
const OLD = 24 * 60 * MINUTE;

const file = z.object({
  /** The run that was going on at the last look, and when it should end. */
  run: z.object({ seen: z.number(), end: z.number().nullable() }).nullable(),
  done: z.object({ name: z.string(), at: z.number(), sure: z.boolean(), seen: z.boolean().default(false), told: z.boolean().default(false) }).nullable(),
  /** The machine said at the last look that it was finished, so that is not news any more. */
  told: z.boolean()
});

/**
 * Notices that the dishwasher is done and remembers it until someone says that the dishes are out or a new run
 * begins, also when WattF restarts. The machine
 * itself says "finished" only briefly before it switches off, and WattF does not look while no screen is open. That is why
 * the expected end is remembered too. The door says nothing: it opens by itself to dry, and people leave it open with the dishes in it.
 */
export class FinishWatch {
  private state: z.infer<typeof file> = { run: null, done: null, told: false };
  private path: string;

  constructor(dir: string) {
    this.path = join(dir, 'finish.json');
    const saved = file.safeParse(readJson(this.path));
    if (saved.success) this.state = saved.data;
  }

  get done(): Finish | null { return this.state.done; }

  /** A fresh answer from the machine. */
  seen({ name, report }: Pick<Device, 'name' | 'report'>, now: number) {
    const before = this.state, { activity } = report, left = (report.minutesLeft ?? NaN) * MINUTE;
    // an error or an unknown state tells nothing about the end
    if (!activity || activity === 'unknown') return;
    if (activity === 'running') return this.keep({ run: { seen: now, end: Number.isNaN(left) ? null : now + left }, done: null, told: false });
    if (activity === 'ready') {
      const end = (report.startsAt ?? NaN) + left;
      return this.keep({ run: Number.isNaN(end) ? null : { seen: now, end }, done: null, told: false });
    }
    const { run } = before, told = activity === 'finished', stopped = !told && run?.end != null && run.end - now > EARLY;
    const news = run ? !stopped : told && !before.told;
    if (news) {
      const at = run ? Math.min(now, Math.max(run.end ?? now, run.seen)) : now;
      return this.keep({ run: null, done: now - at < OLD ? { name, at, sure: true, seen: false, told: false } : null, told });
    }
    this.keep({ ...before, run: null, told });
  }

  /** The machine did not answer. Some switch their connection off after the program. */
  silent({ name }: Pick<Device, 'name'>, now: number) {
    const { run, done } = this.state;
    if (done || run?.end == null || now < run.end + SILENT || now - run.end >= OLD) return;
    this.keep({ ...this.state, done: { name, at: run.end, sure: false, seen: false, told: false } });
  }

  /** Someone knows that it is done. `at` says which message, so an old screen never changes a newer one. */
  know(at: number) {
    const { done } = this.state;
    if (done?.at === at) this.keep({ ...this.state, run: null, done: { ...done, seen: true } });
  }

  /** Someone stopped the program. The machine then says that it is finished, but the dishes are not clean. */
  stopped() { this.keep({ run: null, done: null, told: true }); }

  /** Someone took the dishes out. */
  emptied(at: number) {
    if (this.state.done?.at === at) this.keep({ ...this.state, run: null, done: null });
  }

  /** Someone says that clean dishes are still in it, for example because WattF did not see the end. */
  full(name: string, now: number) {
    if (!this.state.done && !this.state.run) this.keep({ ...this.state, done: { name, at: now, sure: true, seen: true, told: true } });
  }

  private keep(next: z.infer<typeof file>) {
    const changed = JSON.stringify(next) !== JSON.stringify(this.state);
    this.state = next;
    // a full disk must not stop the screen
    try { if (changed) writeSafely(this.path, JSON.stringify(next)); } catch (e) { console.warn(`Onthouden dat de vaatwasser klaar is lukt niet: ${e instanceof Error ? e.message : String(e)}`); }
  }
}
