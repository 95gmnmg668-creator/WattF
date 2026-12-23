import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import type { Appointment } from '../shared/agenda.ts';
import { HOUR, localHour } from '../shared/time.ts';
import type { Calendar } from '../shared/types.ts';
import { readJson, writeSafely } from './tokens.ts';

/** The phone sends this many days ahead. After that WattF knows nothing about the calendar any more. */
const COVERS = 7 * 24 * HOUR;
/** The phone sends once a day, not always at the same minute. */
const FRESH = 26 * HOUR;
const MOST = 500, LONGEST = 120;

const file = z.object({ key: z.string(), at: z.number().nullable(), list: z.array(z.object({ start: z.number(), title: z.string() })) });
const field = z.union([z.string(), z.array(z.string()), z.null()]);
const delivery = z.object({ tijden: field, titels: field });
const TIME = /^(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?)(Z|[+-]\d\d:?\d\d)$/;

const hashOf = (key: string) => createHash('sha256').update(key).digest();
/** Shortcuts puts every item of a list on its own line. */
const lines = (f: z.infer<typeof field>) => (Array.isArray(f) ? f : f ? f.split(/\r?\n/) : []);

/** The appointments in what the phone sent. A string says what is wrong with it, without repeating any of it. */
export function appointmentsIn(body: unknown): Appointment[] | string {
  const sent = delivery.safeParse(body);
  if (!sent.success) return 'De velden tijden en titels horen er allebei in te staan.';
  const times = lines(sent.data.tijden).map((t) => t.trim()), titles = lines(sent.data.titels);
  // a wrong pair would send someone to the wrong place, so then nothing is used
  if (times.length !== titles.length) return 'Het aantal tijden en titels verschilt.';
  if (times.length > MOST) return 'Dit zijn te veel afspraken. Kies de komende 7 dagen.';
  const list: Appointment[] = [];
  for (const [i, time] of times.entries()) {
    const [, local, zone] = TIME.exec(time) ?? [], start = local ? Date.parse(local + (zone === 'Z' ? zone : `${zone!.slice(0, 3)}:${zone!.slice(-2)}`)) : NaN;
    if (Number.isNaN(start)) return 'De tijden staan niet in ISO 8601 met de tijd erbij.';
    const title = titles[i]!.trim().slice(0, LONGEST);
    // something that lasts all day starts at midnight and is nothing to leave for
    if (title && localHour(start) !== 0) list.push({ start, title });
  }
  return list;
}

/**
 * The family calendar as a phone delivers it. The phone has a key of its own that can only hand in a list: it reads
 * nothing and operates nothing. The appointments stay in data/, and are erased once they have begun.
 */
export class CalendarBox {
  private state: z.infer<typeof file> | null = null;
  private problem: string | null = null;
  private path: string;

  constructor(dir: string) {
    this.path = join(dir, 'agenda.json');
    const saved = file.nullable().safeParse(readJson(this.path));
    if (saved.success) this.state = saved.data;
  }

  /** A new key for the phone. The previous one stops working. Only its fingerprint is kept. */
  link(): string {
    const key = randomBytes(24).toString('base64url');
    this.keep({ key: hashOf(key).toString('hex'), at: null, list: [] });
    this.problem = null;
    return key;
  }

  /** Forgets the key and every appointment. */
  unlink() { this.keep(null); this.problem = null; }

  knows(key: string): boolean { return !!this.state && timingSafeEqual(hashOf(key), Buffer.from(this.state.key, 'hex')); }

  /** Replaces the whole list, so an appointment that was cancelled disappears too. A string says why nothing changed. */
  deliver(body: unknown, now: number): number | string {
    const list = appointmentsIn(body);
    if (typeof list === 'string') return this.refuse(list);
    const ahead = list.filter((a) => a.start > now && a.start <= now + COVERS);
    this.keep({ ...this.state!, at: now, list: ahead });
    this.problem = null;
    return ahead.length;
  }

  /** Shown in the settings: on the phone itself nobody sees what went wrong in the morning. */
  refuse(problem: string): string { return (this.problem = problem); }

  appointments(now: number): Appointment[] {
    const { state } = this;
    if (state?.list.some((a) => a.start <= now)) {
      // a full disk must not stop the screen
      try { this.keep({ ...state, list: state.list.filter((a) => a.start > now) }); } catch (e) { console.warn(`Voorbije afspraken wissen lukt niet: ${e instanceof Error ? e.message : String(e)}`); }
    }
    return state?.list.filter((a) => a.start > now) ?? [];
  }

  status(now: number): Calendar {
    const at = this.state?.at ?? null, age = at == null ? 0 : now - at;
    return { linked: !!this.state, at, count: this.appointments(now).length, age: age > COVERS ? 'expired' : age > FRESH ? 'old' : 'fresh', problem: this.problem };
  }

  private keep(next: z.infer<typeof file> | null) {
    writeSafely(this.path, JSON.stringify(next));
    this.state = next;
  }
}
