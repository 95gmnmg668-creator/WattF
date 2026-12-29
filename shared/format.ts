import type { Version } from './types.ts';
import { HOUR, ZONE, localHour, startOfDay } from './time.ts';

export const euro = (n: number) => `${n < -0.004 ? '−' : ''}€${Math.abs(n).toFixed(2).replace('.', ',')}`;

export function clock(ms: number): string {
  const minutes = Math.round(localHour(Math.round(ms / 60_000) * 60_000) * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** "18:00", "vannacht 02:00" or "morgen 10:00", seen from `now`. */
export function moment(ms: number, now: number): string {
  const tomorrow = startOfDay(now, 1);
  if (ms < tomorrow) return localHour(now) >= 6 && localHour(ms) < 6 ? `vannacht ${clock(ms)}` : clock(ms);
  if (ms < tomorrow + 6 * HOUR) return `vannacht ${clock(ms)}`;
  return `morgen ${clock(ms)}`;
}

/** The same moment inside a sentence: "om 18:00" or "morgen om 10:00". */
export const at = (ms: number, now: number) => moment(ms, now).replace(/(?=\d\d:)/, 'om ');

/** Something that is over, after "sinds": "14:10" or "gisteren 23:40". */
export const ago = (ms: number, now: number) => `${ms < startOfDay(now) ? 'gisteren ' : ''}${clock(ms)}`;

/** "3 uur" or "2 dagen", rounded down. */
export function lasting(ms: number): string {
  const minutes = Math.floor(ms / 60_000), hours = Math.floor(minutes / 60);
  if (hours >= 48) return `${Math.floor(hours / 24)} dagen`;
  return hours ? `${hours} uur` : `${minutes} ${minutes === 1 ? 'minuut' : 'minuten'}`;
}

/** "van 13:00 tot 16:00" or "morgen van 05:00 tot 09:00". */
export const period = ({ start, end }: { start: number; end: number }, now: number) => `${moment(start, now).replace(/(?=\d\d:)/, 'van ')} tot ${clock(end)}`;

const day = new Intl.DateTimeFormat('nl-NL', { timeZone: ZONE, weekday: 'short', day: 'numeric', month: 'short' });
/** "wo 23 dec" */
export const dayOf = (ms: number) => day.format(ms).replaceAll('.', '');

const weekday = new Intl.DateTimeFormat('nl-NL', { timeZone: ZONE, weekday: 'long' });
/** "vandaag", "gisteren" or "maandag", for a day less than a week ago. */
export const dayName = (ms: number, now: number) => (ms >= startOfDay(now) ? 'vandaag' : ms >= startOfDay(now, -1) ? 'gisteren' : weekday.format(ms));

const long = new Intl.DateTimeFormat('nl-NL', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long' });
/** "zaterdag 2 januari" */
export const dateLong = (ms: number) => long.format(ms);

const month = new Intl.DateTimeFormat('nl-NL', { timeZone: 'UTC', month: 'long', year: 'numeric' });
/** "maart 2026" for "2026-03" */
export const monthName = (name: string) => month.format(new Date(`${name}-01`));

/** "maart" for "2026-03" */
export const monthOnly = (name: string) => monthName(name).split(' ')[0]!;
/** Whole euros, for an estimate. */
export const euroRound = (n: number) => `€${Math.round(n)}`;

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function list(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} en ${names.at(-1)}`;
}

export const watts = (w: number) => Math.abs(w) >= 1000 ? `${(w / 1000).toFixed(1).replace('.', ',')} kW` : `${Math.round(w)} W`;
export const energy = (kwh: number) => `${kwh.toFixed(kwh < 9.95 ? 1 : 0).replace('.', ',').replace(',0', '')} kWh`;
export const degrees = (c: number) => `${c.toFixed(1).replace('.', ',').replace(',0', '')} °C`;

const short = new Intl.DateTimeFormat('nl-NL', { timeZone: ZONE, day: 'numeric', month: 'short' });
/** The moment a version was made is its number: that also says how old it is. */
export const versionName = (at: number) => `${short.format(at).replace('.', '')} ${clock(Math.floor(at / 60_000) * 60_000)}`;
export const versionText = ({ at, newest }: Pick<Version, 'at' | 'newest'>) => `Versie ${versionName(at)}${newest == null ? '' : newest ? ', de nieuwste' : ', er is een nieuwere'}`;
