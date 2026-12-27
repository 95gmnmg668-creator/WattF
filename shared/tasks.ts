import { capital } from './format.ts';
import { HOUR, localDate, startOfDay } from './time.ts';

/** `from`: the first day on which it shows, as YYYY-MM-DD. null: at once. */
export interface Task { id: number; text: string; from: string | null }
/** `done`: just ticked, so it can still be taken back. */
export type Open = Task & { done: boolean };
export interface Tasks { /** To do now, the newest first. */ due: Open[]; /** For another day, the nearest first. */ later: Open[] }

/** What a sentence asks to remember. `clock`: a time was named, and WattF gives no signal at that time. */
export interface TaskWish { texts: string[]; from: string | null; clock: boolean }

export const LONGEST = 80;
const DAYS = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const DAY = new RegExp(`\\b(?:(?:op|voor|aanstaande|komende) )*(?:(vandaag)|(overmorgen)|(morgen)(ochtend|middag|avond)?|(${DAYS.join('|')})(ochtend|middag|avond)?|(\\d{1,2}) (${MONTHS.join('|')}))\\b`, 'i');
/** Days WattF cannot count to. Guessing would show the task on the wrong day. */
const UNKNOWN_DAY = new RegExp(`\\b(?:(?:elke|iedere|volgende|volgend|om de) (?:dag|week|weekend|maand|jaar|ochtend|middag|avond|${DAYS.join('|')})|(?:dagelijks|wekelijks|maandelijks)|over (?:een|\\w+) (?:dag|dagen|week|weken|maand|maanden)|(?:dit|in het|het) weekend)\\b`, 'i');
const QUESTION = /^(wat|wie|welke?|waar|waarom|wanneer|hoe|hoeveel|is|zijn|heb|hebben|heeft|ben|moet|moeten|kan|kun|mag|zal|staat|staan|komt|gaat|wordt|regent)\b/i;
const FORMS: RegExp[] = [
  /^(?:niet vergeten|herinnering|onthouden?|onthoud(?: dat)?|denk (?:eraan|er aan)|denk aan)(?:\s*:\s*|\s+)(.+)$/i,
  /^herinner (?:me|mij|ons) (?:er ?aan )?(.+)$/i,
  /^vergeet niet (.+)$/i,
  /^vergeet (.+) niet$/i,
  /^(?:(?:ik|we|wij|je) (?:mag|mogen|moet|moeten) )?(.+?) niet vergeten$/i
];

/** The day in a sentence, seen from `now`, and the sentence without it. null when that day does not exist. */
function dayIn(text: string, now: number): { from: string | null; text: string } | null {
  const found = DAY.exec(text);
  if (!found) return { from: null, text };
  const [all, today, after, tomorrow, part, weekday, part2, date, month] = found, day = (n: number) => localDate(startOfDay(now, n) + HOUR), noon = Date.parse(`${day(0)}T12:00:00Z`);
  // on the day itself "morgenavond" is this evening
  const piece = part ?? part2, rest = text.replace(all, piece ? `van${piece.toLowerCase().replace('ochtend', 'morgen')}` : '').replace('vanmorgen', 'vanochtend').replace(/\s+/g, ' ').trim();
  if (today) return { from: null, text: rest };
  if (after || tomorrow) return { from: day(after ? 2 : 1), text: rest };
  // on a Saturday "zaterdag" is the next one: for the day itself people say "vandaag"
  if (weekday) return { from: day((DAYS.indexOf(weekday.toLowerCase()) - new Date(noon).getUTCDay() + 6) % 7 + 1), text: rest };
  const m = MONTHS.indexOf(month!.toLowerCase()), year = new Date(noon).getUTCFullYear(), on = (y: number) => new Date(Date.UTC(y, m, Number(date), 12));
  const next = [on(year), on(year + 1)].find((d) => d.getTime() >= noon)!;
  return next.getUTCMonth() === m ? { from: next.toISOString().slice(0, 10), text: rest } : null;
}

/** "melk en brood" are two things, "opa en oma bellen" is one. */
function apart(text: string): string[] {
  const parts = text.split(/\s*,\s*|\s+en\s+/).filter(Boolean);
  return parts.length > 1 && parts.every((p) => !/\s/.test(p.replace(/^(?:de|het|een) /i, ''))) ? parts : [text];
}

/**
 * What someone wants to be reminded of. null when the sentence asks for something else. 'what' when it does not say
 * what, 'day' when the day is not clear. `loose`: also "zaterdag stofzuigen", for a sentence that means nothing else.
 */
export function taskIn(sentence: string, now: number, loose = false): TaskWish | 'what' | 'day' | null {
  const said = sentence.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').replace(/^(?:(?:h[eé]y?|oke|ok|watt? ?f)\b[, ]*)+/i, '').replace(/,? (?:alsjeblieft|alstublieft|aub)$/i, '');
  if (!said || said.endsWith('?') || QUESTION.test(said)) return null;
  let body = FORMS.map((f) => f.exec(said)?.[1]).find((m) => m != null);
  if (body == null) {
    if (/^(?:niet vergeten|herinner (?:me|mij|ons)|vergeet niet|onthoud)$/i.test(said)) return 'what';
    if (!loose || DAY.exec(said)?.index !== 0 || said.split(' ').length > 8 || /\b(?:alarm|wekker|timer)\b/i.test(said)) return null;
    body = said;
  }
  if (UNKNOWN_DAY.test(body)) return 'day';
  const day = dayIn(body, now);
  if (!day) return 'day';
  let text = day.text.replace(/^[\s,:]+|[\s,:]+$/g, '');
  // "om melk te kopen" becomes "melk kopen"
  if (/^(?:om )?.*\bte \w+n$/i.test(text) && !/^te /i.test(text)) text = text.replace(/^om /i, '').replace(/\bte (\w+n)$/i, '$1');
  text = text.replace(/^(?:aan|dat (?:ik|we|wij)|ik moet|we moeten) /i, '').replace(/^(?:de|het|een) /i, '').trim();
  if (!text || /^(?:het|dat|dit|iets|me|mij|ons|maar|dat maar|er ?aan)$/i.test(text)) return 'what';
  return { texts: apart(text).map((t) => capital(t.replace(/^(?:de|het|een) /i, '')).slice(0, LONGEST)), from: day.from, clock: /\bom (?:half |kwart (?:voor|over) )?(?:\d|een\b|twee\b|drie\b|vier\b|vijf\b|zes\b|zeven\b|acht\b|negen\b|tien\b|elf\b|twaalf\b)/i.test(text) };
}

/** Space for the buttons beside "Niet vergeten", and what one takes, in pixels at the usual size of the letters. */
const ROOM = 410, CHIP = 62, LETTER = 10, MORE = 64;

/** How many tasks fit on one row. A second row would cover the clock, so the others go behind a button. */
export function fitting(texts: string[]): number {
  let used = 0;
  for (const [i, text] of texts.entries()) {
    used += CHIP + LETTER * text.length;
    if (used + (i < texts.length - 1 ? MORE : 0) > ROOM) return Math.max(1, i);
  }
  return texts.length;
}
