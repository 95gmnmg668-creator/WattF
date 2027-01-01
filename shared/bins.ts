import { capital, dayName, list } from './format.ts';
import { HOUR, localDate, localHour, startOfDay } from './time.ts';

export const BINS = { rest: 'restafval', gft: 'GFT', pmd: 'PMD', paper: 'papier' } as const;
export type BinKind = keyof typeof BINS;
/** `date` as YYYY-MM-DD, the day of the collection. */
export interface BinDay { date: string; kinds: BinKind[] }

/** The message shows from this hour on the evening before, until this hour on the day itself. */
const EVENING = 17, MORNING = 9, /** By this hour on the day itself the bins have been emptied. */ EMPTIED = 15, /** After this many days nobody needs to hear it any more. */ WEEK = 7, MOST = 400;

const WORDS: [RegExp, BinKind][] = [[/rest/i, 'rest'], [/gft|groente|tuin/i, 'gft'], [/pmd|plastic/i, 'pmd'], [/papier|karton/i, 'paper']];
const LINE = /^(?:(\d{4})-(\d\d?)-(\d\d?)|(\d\d?)-(\d\d?)-(\d{4}))[\s,;:]+(.+)$/;

/** Midnight at the start of that day. Noon in UTC falls on the same day here. */
export const dayStart = (date: string) => startOfDay(Date.parse(`${date}T12:00:00Z`));

/** The days in a pasted list, one collection on every line. A string says what is wrong, and on which line. */
export function binDaysIn(text: string): BinDay[] | string {
  const days = new Map<string, BinKind[]>();
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const [, y, m, d, d2, m2, y2, rest] = LINE.exec(line) ?? [];
    if (!rest) return `Regel ${i + 1} begint niet met een datum zoals 2030-01-31, met daarachter het afval.`;
    const date = `${y ?? y2}-${(m ?? m2)!.padStart(2, '0')}-${(d ?? d2)!.padStart(2, '0')}`, ms = Date.parse(`${date}T12:00:00Z`);
    // 31 February would quietly become a day in March
    if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) return `De datum op regel ${i + 1} bestaat niet.`;
    const kinds = WORDS.filter(([word]) => word.test(rest)).map(([, kind]) => kind);
    if (!kinds.length) return `Op regel ${i + 1} staat geen restafval, GFT, PMD of papier.`;
    days.set(date, [...new Set([...days.get(date) ?? [], ...kinds])]);
  }
  if (!days.size) return 'De lijst is leeg.';
  if (days.size > MOST) return 'Dit zijn te veel dagen. Plak hooguit een jaar.';
  return [...days].map(([date, kinds]) => ({ date, kinds })).sort((a, b) => a.date.localeCompare(b.date));
}

/** What has to be put outside now. `out` is the day for which someone said that it is done. */
export function binNotice(days: BinDay[], out: string | null, now: number): BinDay | null {
  const hour = localHour(now), date = hour >= EVENING ? localDate(startOfDay(now, 1) + HOUR) : hour < MORNING ? localDate(now) : null;
  return date === out ? null : days.find((d) => d.date === date) ?? null;
}

/** What stands empty at the street. `done` is the newest day for which someone brought the bins in. The date is the newest one here. */
export function binsBack(days: BinDay[], done: string | null, now: number): BinDay | null {
  const today = localDate(now), from = localDate(startOfDay(now, -WEEK) + HOUR);
  const left = days.filter((d) => d.date > from && d.date > (done ?? '') && (d.date < today || (d.date === today && localHour(now) >= EMPTIED)));
  return left.length ? { date: left.at(-1)!.date, kinds: [...new Set(left.flatMap((d) => d.kinds))] } : null;
}

export function backText({ date, kinds }: BinDay, now: number): { title: string; text: string } {
  const several = kinds.length > 1, day = dayName(dayStart(date), now);
  return { title: `Haal de ${several ? 'kliko’s' : 'kliko'} met ${list(kinds.map((k) => BINS[k]))} weer binnen.`, text: `${capital(day)} geleegd` };
}

export function binText({ date, kinds }: BinDay, now: number): { title: string; text: string } {
  const several = kinds.length > 1;
  return {
    title: `Zet de ${several ? 'kliko’s' : 'kliko'} met ${list(kinds.map((k) => BINS[k]))} buiten.`,
    text: date === localDate(now) ? `Vandaag ${several ? 'worden ze' : 'wordt hij'} geleegd` : 'Morgen geleegd'
  };
}
