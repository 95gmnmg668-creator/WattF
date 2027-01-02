import { clock } from './format.ts';
import type { Point } from './map.ts';
import { HOUR, localDate, localHour, startOfDay } from './time.ts';

const MINUTE = 60_000;

export interface Spot extends Point { name: string }
/** Someone who has to be somewhere on time. `times`: when to arrive in minutes after midnight, by day from 1 for Monday. `via`: where someone passes who does not take the fastest road. `usual`: the seconds the road mostly takes. */
export interface Trip { id: number; name: string; from: Spot; to: Spot; via: Point[]; times: Record<string, number>; usual: number; once?: Once | null }
/** Another time to arrive on one day, such as "2030-01-16". The usual time comes back by itself. */
export interface Once { day: string; at: number }
/** The next day on which someone has to be there: `at` counts, `usual` is what it is without an exception. */
export interface Next extends Once { usual: number }
/** What the road takes now, and what it mostly takes at this hour, in seconds. */
export interface Drive { at: number; seconds: number; usual: number }

/** From the usual traffic to a road that is stuck. `unknown` when the traffic could not be fetched. */
export type Crowd = 'normal' | 'busier' | 'busy' | 'jammed' | 'unknown';
/** `extra`: minutes longer than usual. `late`: minutes after the time to arrive, for who leaves now. */
export interface TripNotice { id: number; name: string; phase: 'before' | 'now' | 'late'; crowd: Crowd; leave: number; there: number; minutes: number; extra: number; late: number; /** This day has its own time. */ once: boolean }

/** The message shows from an hour before someone has to leave until half an hour after. */
export const AHEAD = HOUR, AFTER = HOUR / 2;
/** Traffic of longer ago says nothing about now. */
const FRESH = 20 * MINUTE;

export const DAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];

/** From 1 for Monday. */
export const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay() || 7;

/** When someone has to arrive on the day that contains `now`, also on the day the clock changes. null on a day without a trip. */
export function arrivalOn({ times, once }: Pick<Trip, 'times' | 'once'>, now: number): number | null {
  const usual = times[weekday(localDate(now))], arrive = usual != null && once?.day === localDate(now) ? once.at : usual;
  if (arrive == null) return null;
  const guess = startOfDay(now) + arrive * MINUTE;
  return guess + Math.round((arrive / 60 - localHour(guess)) * 60) * MINUTE;
}

/** The next time that someone has to arrive. `gone`: the day on which they left already or stay at home. */
export function nextTime(trip: Pick<Trip, 'times' | 'once'>, now: number, gone?: string): Next | null {
  for (let i = 0; i <= 7; i++) {
    const noon = startOfDay(now, i) + 12 * HOUR, day = localDate(noon), arrive = arrivalOn(trip, noon);
    if (arrive != null && arrive > now && day !== gone) { const usual = trip.times[weekday(day)]!; return { day, usual, at: trip.once?.day === day ? trip.once.at : usual }; }
  }
  return null;
}

/** Colours follow the share, and a few minutes on a short road are never a jam. */
export function crowdOf(seconds: number, usual: number): Crowd {
  const extra = (seconds - usual) / 60, share = seconds / usual;
  return extra >= 10 && share >= 1.5 ? 'jammed' : extra >= 5 && share >= 1.25 ? 'busy' : extra >= 3 && share >= 1.1 ? 'busier' : 'normal';
}

/** What to tell someone now, or null. Without fresh traffic it counts with the usual time, because silence would look like time enough. */
export function tripNotice(trip: Trip, drive: Drive | null, now: number): TripNotice | null {
  const arrive = arrivalOn(trip, now);
  if (arrive == null) return null;
  const known = drive && Math.abs(now - drive.at) <= FRESH ? drive : null, seconds = known?.seconds ?? trip.usual, usual = known?.usual ?? trip.usual;
  const leave = Math.floor((arrive - seconds * 1000) / MINUTE) * MINUTE;
  if (now < leave - AHEAD || now >= leave + AFTER) return null;
  const late = Math.floor((now - leave) / MINUTE);
  return {
    id: trip.id, name: trip.name, phase: now < leave ? 'before' : late < 2 ? 'now' : 'late', crowd: known ? crowdOf(seconds, usual) : 'unknown',
    leave, there: now < leave ? arrive : arrive + Math.max(0, late) * MINUTE, minutes: Math.round(seconds / 60), extra: Math.max(0, Math.round((seconds - usual) / 60)), late: Math.max(0, late), once: trip.once?.day === localDate(now)
  };
}

/** The days with the same time together: "ma, di en vr om 08:30, do om 09:15". */
export function timesText(times: Trip['times']): string {
  const groups = new Map<number, string[]>();
  DAYS.forEach((day, i) => { const at = times[i + 1]; if (at != null) groups.set(at, [...(groups.get(at) ?? []), day]); });
  return [...groups].map(([at, days]) => `${days.length === 7 ? 'elke dag' : days.join(', ').replace(/, (?=[^,]*$)/, ' en ')} om ${hhmm(at)}`).join(', ');
}
/** Minutes after midnight as a time of day. */
export const hhmm = (at: number) => `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;

const minutes = (n: number) => `${n} ${n === 1 ? 'minuut' : 'minuten'}`;
const HOW: Record<Crowd, string> = { normal: 'Normaal verkeer', busier: 'Iets drukker', busy: 'Druk', jammed: 'Heel druk', unknown: 'Drukte onbekend' };

export function tripText({ name, phase, crowd, leave, there, minutes: takes, extra, late, once }: TripNotice): { title: string; text: string } {
  if (phase === 'before') return { title: `${name}, vertrek vandaag om ${clock(leave)}.`, text: `${crowd === 'normal' ? `${HOW.normal}, ${minutes(takes)} rijden` : crowd === 'unknown' ? `${HOW.unknown}, gerekend met ${minutes(takes)}` : `${HOW[crowd]}, ${minutes(extra)} langer dan normaal`}${once ? `. Vandaag moet je er om ${clock(there)} zijn` : ''}` };
  if (phase === 'late') return { title: `${name}, je komt ${late} min te laat.`, text: `Als je nu vertrekt, ben je er om ${clock(there)}.` };
  return { title: `${name}, je moet nu weg.`, text: `${crowd === 'busier' || crowd === 'busy' || crowd === 'jammed' ? `${HOW[crowd]} op de weg. ` : ''}Zo ben je er om ${clock(there)}.` };
}
