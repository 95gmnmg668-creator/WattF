import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import type { Command } from '../shared/types.ts';
import type { Config } from './config.ts';
import { readJson } from './tokens.ts';

const MINUTE = 60_000;
const DAYS = 90;
/** Something that goes wrong over and over must not fill the memory card. */
const MOST = 1000;
/** A device that misses one or two turns is a hiccup, after that it is gone. */
const GONE = 3;
/** The clock skipped this much: the computer slept. */
const SLEPT = 3 * MINUTE;
/** After this long without a question nobody was asking any more, for example because no screen was open. */
const UNASKED = 20 * MINUTE;

const entry = z.object({
  at: z.number(),
  what: z.enum(['start', 'stop', 'crash', 'slept', 'hiccup', 'lost', 'back', 'command', 'error', 'full']),
  /** A kind of device with a number, 'prices', 'weather', 'rain', 'screen' or 'wattf'. Never a name. */
  about: z.string(),
  text: z.string().optional(),
  minutes: z.number().optional(),
  /** How often within the hour, when more than once. */
  times: z.number().optional(),
  /** The longest that a command took. */
  seconds: z.number().optional(),
  action: z.string().optional(), by: z.string().optional(), status: z.string().optional()
});
export type Entry = z.infer<typeof entry>;

/** Mistakes in WattF itself, where the place in the code helps. */
const BUG = new Set(['TypeError', 'RangeError', 'ReferenceError', 'AssertionError']);

/**
 * Takes out what says something about this home: addresses, keys, folders with the name of the user, and pieces of an answer.
 * What stays is enough to find a fault.
 */
export function clean(text: string): string {
  const short = /is not valid JSON|JSON Parse error|in JSON at/.test(text.split('\n')[0]!) ? text.replace(/^[^\n]*/, 'onleesbaar antwoord') : text;
  return short
    // a place in the code keeps the name of the file
    .replace(/\bhttps?:\/\/[^\s/"')]+(?:\/[^\s/:"'()]+)*\/(?=[^\s/:]+\.\w+:\d)/gi, '')
    .replace(/\b(?:https?|wss?):\/\/[^\s/"')]+/gi, '[adres]')
    .replace(/(?:file:\/\/)?(?:\/[^\s/:"'()]+)+\//g, '')
    .replace(/[A-Za-z]:\\\S*\\/g, '')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+(?![\w-]|:\d)/g, '[adres]')
    .replace(/\b[0-9a-f]{2}(?:[:-][0-9a-f]{2}){5}\b/gi, '[adres]')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '[adres]')
    .replace(/(?<![\w:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?![\w:])/gi, '[adres]')
    .replace(/\b[\w-]+\.(?:local|lan|home|internal|home\.arpa|fritz\.box)\b/gi, '[adres]')
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, '[id]')
    .replace(/(?<![\w-])(?=[\w-]*\d)[\w-]{20,}(?![\w-]|\.[jt]sx?\b)/g, '[id]')
    .slice(0, 400);
}

/** An error in a few words, with the place in the code when it is a mistake of WattF. */
export function describe(error: unknown): string {
  if (error instanceof z.ZodError) return `onverwacht antwoord bij ${clean([...new Set(error.issues.slice(0, 5).map((i) => i.path.filter((p) => typeof p === 'string').join('.') || 'het begin'))].join(', '))}`;
  if (error instanceof SyntaxError) return 'onleesbaar antwoord';
  if (!(error instanceof Error)) return clean(String(error));
  const cause = error.cause instanceof Error ? ` (${error.cause.message})` : '';
  const place = BUG.has(error.name) ? (error.stack ?? '').split('\n').filter((l) => /^\s*at /.test(l)).slice(0, 3).map((l) => l.trim()).join(' ') : '';
  return clean(`${error.message}${cause}${place && ` ${place}`}`);
}

const read = (path: string): Entry[] => {
  let text: string;
  try { text = readFileSync(path, 'utf8'); } catch { return []; }
  // the power may have gone halfway a line
  return text.split('\n').flatMap((line) => { try { return [entry.parse(JSON.parse(line))]; } catch { return []; } });
};
const names = (dir: string) => { try { return readdirSync(dir).filter((n) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(n)).sort(); } catch { return []; } };

/** Everything in the logbook since that moment. */
export function readLogbook(dir: string, since = 0): Entry[] {
  const folder = join(dir, 'logboek');
  return names(folder).filter((n) => n >= `${localDate(since)}.jsonl`).flatMap((n) => read(join(folder, n))).filter((e) => e.at >= since).sort((a, b) => a.at - b.at);
}

/**
 * What happened in and around WattF, one small text file per day in data/.../logboek. For finding faults and patterns:
 * how much power was used is not in here, `history`, `readings` and `usage` already hold that. Stays on this computer.
 */
export class Logbook {
  private dir: string;
  private clock: () => number;
  private about = new Map<string, string>();
  private lines: Entry[] = [];
  /** What already stands in the logbook this hour, and how often it came back since. */
  private again = new Map<string, { entry: Entry; until: number; times: number }>();
  private silent = new Map<string, { since: number; last: number; fails: number; told: Set<string> }>();
  private today = '';
  private count = 0;
  /** Today's file ends halfway a line, after a power cut. */
  private torn = false;
  private beat: number;
  private timer: NodeJS.Timeout;
  private closed = false;

  constructor(dir: string, clock: () => number = Date.now) {
    this.dir = join(dir, 'logboek');
    this.clock = clock;
    const now = this.beat = clock(), last = names(this.dir).at(-1), before = last && read(join(this.dir, last)).at(-1);
    this.day(now);
    if (before && before.what !== 'stop' && before.what !== 'crash') {
      // the meter is written every minute, so that says until when WattF still ran
      const saved = z.object({ at: z.number() }).safeParse(readJson(join(dir, 'history', 'last.json')));
      const until = Math.max(before.at, saved.success && saved.data.at <= now ? saved.data.at : 0);
      this.write({ at: now, what: 'crash', about: 'wattf', text: 'Vorige keer niet netjes gestopt, bijvoorbeeld door stroomuitval', minutes: Math.round((now - until) / MINUTE) });
    }
    this.timer = setInterval(() => this.tick(), MINUTE);
    this.timer.unref();
  }

  /** Devices are written down by kind. With two of a kind they get a number, in the order of the settings. */
  knows({ devices }: Pick<Config, 'devices'>) {
    for (const { id, kind } of devices) {
      const same = devices.filter((d) => d.kind === kind);
      this.about.set(id, same.length > 1 ? `${kind} ${same.findIndex((d) => d.id === id) + 1}` : kind);
    }
  }

  started(version: number | null) { this.write({ at: this.clock(), what: 'start', about: 'wattf', ...(version && { text: `versie ${new Date(version).toISOString().slice(0, 16)}` }) }); }

  /** An answer from a device or a source on the internet. */
  works(id: string) {
    const s = this.silent.get(id), at = this.clock();
    if (!s) return;
    this.silent.delete(id);
    if (s.fails >= GONE) this.write({ at, what: 'back', about: this.of(id), minutes: Math.round(((at - s.last > UNASKED ? s.last : at) - s.since) / MINUTE) });
  }

  /** No answer, or a wrong one. */
  fails(id: string, error: unknown) {
    const at = this.clock(), text = describe(error), s = this.silent.get(id) ?? { since: at, last: at, fails: 0, told: new Set<string>() };
    this.silent.set(id, s);
    s.fails++;
    s.last = at;
    if (s.fails === 1) return this.repeated({ at, what: 'hiccup', about: this.of(id), text });
    // another reason halfway is worth knowing, such as a login that expired
    if (s.fails < GONE || s.told.has(text) || s.told.size >= 5) return;
    s.told.add(text);
    this.write({ at, what: 'lost', about: this.of(id), text });
  }

  /** How a command ended. */
  command({ device, action, by, status, reason, at }: Command) {
    const now = this.clock();
    this.repeated({ at: now, what: 'command', about: this.of(device), action, by, status, seconds: Math.round((now - at) / 100) / 10, ...(reason && { text: clean(reason) }) });
  }

  error(what: string, error: unknown, about = 'wattf') { this.repeated({ at: this.clock(), what: 'error', about, text: clean(error === undefined ? what : `${clean(what)}: ${describe(error)}`) }); }

  /** WattF is about to fall over. */
  crash(error: unknown) {
    this.write({ at: this.clock(), what: 'crash', about: 'wattf', text: describe(error) });
    this.end();
  }

  close() {
    if (this.closed) return;
    this.settle(Infinity);
    this.write({ at: this.clock(), what: 'stop', about: 'wattf' });
    this.end();
  }

  /** Everything since that moment, also what is not written down yet. */
  since(from: number): Entry[] {
    this.flush();
    const open = [...this.again.values()].flatMap(({ entry, times }) => (times ? [{ ...entry, times }] : []));
    return [...readLogbook(join(this.dir, '..'), from), ...open].sort((a, b) => a.at - b.at);
  }

  /** The day from which there is a logbook. */
  begun(): number { this.flush(); const first = names(this.dir)[0]; return (first && read(join(this.dir, first))[0]?.at) || this.clock(); }

  /** Once a minute. */
  tick() {
    const now = this.clock();
    if (now - this.beat > SLEPT) this.write({ at: now, what: 'slept', about: 'wattf', minutes: Math.round((now - this.beat) / MINUTE) });
    this.beat = now;
    this.settle(now);
    this.flush();
  }

  private end() { this.flush(); this.closed = true; clearInterval(this.timer); }
  of(id: string) { return this.about.get(id) ?? (id === 'prices' || id === 'weather' || id === 'rain' ? id : 'other'); }

  /** The first time at once. After that only how often, once an hour. */
  private repeated(e: Entry) {
    const key = [e.what, e.about, e.action, e.by, e.status, e.text].join('|'), known = this.again.get(key);
    if (!known) {
      // whoever makes up a new text every time still gets no more than this
      if (this.again.size < 200) this.again.set(key, { entry: { ...e }, until: e.at + HOUR, times: 0 });
      return this.write(e);
    }
    known.times++;
    known.entry.at = e.at;
    if (e.seconds != null) known.entry.seconds = known.times === 1 ? e.seconds : Math.max(known.entry.seconds!, e.seconds);
  }

  private settle(now: number) {
    for (const [key, { entry, until, times }] of this.again) {
      if (now < until) continue;
      this.again.delete(key);
      if (times) this.write({ ...entry, times });
    }
  }

  private write(e: Entry) { if (!this.closed) this.lines.push(e); }

  private day(now: number) {
    this.today = localDate(now);
    const file = join(this.dir, `${this.today}.jsonl`);
    this.count = read(file).length;
    try { this.torn = !/(^|\n)$/.test(readFileSync(file, 'utf8')); } catch { this.torn = false; }
    const oldest = localDate(startOfDay(now, -DAYS));
    for (const name of names(this.dir)) if (name < `${oldest}.jsonl`) try { rmSync(join(this.dir, name)); } catch { /* next time */ }
  }

  private flush() {
    const waiting = this.lines;
    this.lines = [];
    // never through `complain`: that ends up here again
    try {
      for (const e of waiting) {
        if (localDate(e.at) !== this.today) this.day(e.at);
        if (this.count > MOST) continue;
        const line: Entry = this.count++ < MOST ? e : { at: e.at, what: 'full', about: 'wattf' };
        mkdirSync(this.dir, { recursive: true });
        appendFileSync(join(this.dir, `${this.today}.jsonl`), `${this.torn ? '\n' : ''}${JSON.stringify(line)}\n`, { mode: 0o600 });
        this.torn = false;
      }
    } catch (e) { console.warn(`Logboek bijhouden lukt niet: ${e instanceof Error ? e.message : String(e)}`); }
  }
}
