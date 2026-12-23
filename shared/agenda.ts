import { clock } from './format.ts';
import { HOUR } from './time.ts';

/** One appointment as it stands in a calendar. Only the start and the title are needed. */
export interface Appointment { start: number; title: string }
export interface Reminder { start: number; text: string }

/** An appointment shows from two hours before it starts until it starts, two at most. */
const AHEAD = 2 * HOUR, MOST = 2;

/** How people say where they are going. Anything else is repeated as it stands in the calendar. */
const TO: Record<string, string> = {
  kapper: 'de kapper', tandarts: 'de tandarts', huisarts: 'de huisarts', dokter: 'de dokter', orthodontist: 'de orthodontist', fysio: 'de fysio', ziekenhuis: 'het ziekenhuis',
  opticien: 'de opticien', garage: 'de garage', sportschool: 'de sportschool', school: 'school', zwemles: 'zwemles', training: 'training', voetbal: 'voetbal', voetbaltraining: 'voetbaltraining',
  hockey: 'hockey', tennis: 'tennis', yoga: 'yoga', muziekles: 'muziekles', pianoles: 'pianoles', rijles: 'rijles', bijles: 'bijles'
};

/** "Kapper Robin" becomes "Robin, je moet om 14:30 naar de kapper." Without a known name or place it guesses nothing. */
export function sentence({ start, title }: Appointment, names: string[]): string {
  const words = title.trim().split(/\s+/), plain = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}-]/gu, '');
  const who = names.filter((n) => words.some((w) => plain(w) === n.toLowerCase()));
  const rest = words.filter((w) => !who.some((n) => plain(w) === n.toLowerCase())).map(plain).filter((w) => w && !['naar', 'de', 'het'].includes(w));
  const to = rest.length === 1 ? TO[rest[0]!] : undefined, time = clock(start);
  return who.length === 1 && to ? `${who[0]}, je moet om ${time} naar ${to}.` : `Om ${time}: ${title.trim()}.`;
}

export const reminders = (list: Appointment[], names: string[], now: number): Reminder[] =>
  list.filter((a) => a.start > now && a.start <= now + AHEAD).sort((a, b) => a.start - b.start).slice(0, MOST).map((a) => ({ start: a.start, text: sentence(a, names) }));
