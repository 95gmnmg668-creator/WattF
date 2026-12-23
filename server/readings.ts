import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { localDate, startOfDay } from '../shared/time.ts';
import type { Device } from '../shared/types.ts';

const MINUTE = 60_000;
/** Watts by which a phase has to change before it is written down. */
const CHANGE = 25;
/** Something is written at least this often, so that a longer silence can only mean that nobody was reading. */
const BEAT = MINUTE;
export const HOLE = 1.5 * MINUTE;
/** Days that the meter is kept in detail. The energy per quarter in `history` stays. */
const DETAIL = 35;
/** Months that temperatures are kept, to compare a winter with the one before. */
const MONTHS = 13;

/**
 * The course of the meter and of the temperatures, in small text files in the data folder. A step in the power keeps its
 * exact moment, because recognising appliances depends on it. Nothing is filled in: a hole in the times is a hole.
 *   meter-2027-01-12.csv         second, watts per phase or in total
 *   temperature-2027-01.csv      second, device, temperature, target, outside, on or off, how it heats or cools
 */
export class Readings {
  private dir: string;
  private lines = new Map<string, string[]>();
  private written: { at: number; watts: number[] } | null = null;
  private skipped: { at: number; watts: number[] } | null = null;
  private flushed = 0;
  private today = '';
  /** What was not read today, in milliseconds, up to `last`. */
  private missed = 0;
  private last = 0;

  constructor(dir: string, now: number) {
    this.dir = join(dir, 'readings');
    this.day(now);
  }

  /** At the start and at midnight: clears away what is too old and finds out what today already missed. */
  private day(now: number) {
    this.today = localDate(now);
    const names = this.names(), oldest = localDate(startOfDay(now, -DETAIL)), month = new Date(Date.UTC(Number(this.today.slice(0, 4)), Number(this.today.slice(5, 7)) - 1 - MONTHS, 1)).toISOString().slice(0, 7);
    for (const name of names) {
      const [, kind, date] = /^(meter|temperature)-([\d-]+)\.csv$/.exec(name) ?? [];
      if (date && date < (kind === 'meter' ? oldest : month)) this.safely(() => rmSync(join(this.dir, name)));
    }
    const midnight = startOfDay(now), times = this.times(`meter-${this.today}.csv`).filter((t) => t >= midnight && t <= now);
    // on the first day nobody can have missed what came before
    const before = names.some((n) => n.startsWith('meter-') && n < `meter-${this.today}.csv`);
    this.missed = 0;
    this.last = before ? midnight : times[0] ?? now;
    for (const t of times) this.follow(t);
  }

  private names() { try { return readdirSync(this.dir); } catch { return []; } }

  private times(name: string): number[] {
    try { return readFileSync(join(this.dir, name), 'utf8').split('\n').map((line) => Number(line.split(',')[0]) * 1000).filter((t) => t > 0); } catch { return []; }
  }

  private follow(at: number) {
    if (at - this.last > HOLE) this.missed += at - this.last;
    this.last = Math.max(this.last, at);
  }

  add({ id, kind, seen, report }: Device) {
    if (seen == null) return;
    if (localDate(seen) !== this.today) { this.flush(); this.day(seen); }
    if (kind === 'grid') {
      this.follow(seen);
      this.meter({ at: seen, watts: report.phases ?? (report.power ? [report.power.value] : []) });
    } else if (report.temperature != null) {
      this.write(`temperature-${this.today.slice(0, 7)}.csv`, seen, [id, report.temperature, report.target ?? '', report.outside ?? '', report.activity ?? '', report.heats ?? report.mode ?? '']);
    }
    if (seen - this.flushed >= MINUTE) this.flush(seen);
  }

  private meter(now: { at: number; watts: number[] }) {
    const { written, skipped } = this;
    if (!now.watts.length) return;
    const changed = !written || written.watts.length !== now.watts.length || now.watts.some((w, i) => Math.abs(w - written.watts[i]!) >= CHANGE);
    if (!changed && now.at - written.at < BEAT) { this.skipped = now; return; }
    // the last moment before a step or a hole, so that those stay as long as they were
    if (skipped && (changed || now.at - skipped.at > HOLE)) this.line(skipped);
    this.line(now);
    this.written = now;
    this.skipped = null;
  }

  private line({ at, watts }: { at: number; watts: number[] }) { this.write(`meter-${localDate(at)}.csv`, at, watts.map(Math.round)); }

  private write(name: string, at: number, values: (string | number)[]) {
    const lines = this.lines.get(name) ?? [];
    lines.push([Math.round(at / 1000), ...values].join(','));
    this.lines.set(name, lines);
  }

  /** For when WattF stops. */
  close() {
    if (this.skipped) this.line(this.skipped);
    this.skipped = null;
    this.flush();
  }

  private flush(now = this.flushed) {
    this.flushed = now;
    const waiting = this.lines;
    this.lines = new Map();
    this.safely(() => {
      if (waiting.size) mkdirSync(this.dir, { recursive: true });
      for (const [name, lines] of waiting) appendFileSync(join(this.dir, name), `${lines.join('\n')}\n`, { mode: 0o600 });
    });
  }

  private safely(work: () => void) {
    // a full disk must not stop the screen
    try { work(); } catch (e) { console.warn(`Metingen bewaren lukt niet: ${e instanceof Error ? e.message : String(e)}`); }
  }

  /** Minutes of today without readings, up to now. */
  missedToday(now: number): number {
    const from = localDate(now) === this.today ? this.last : Math.max(this.last, startOfDay(now)), before = localDate(now) === this.today ? this.missed : 0;
    return Math.round((before + (now - from > HOLE ? now - from : 0)) / MINUTE);
  }
}
