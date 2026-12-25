import { localHour, startOfDay, HOUR } from '../../shared/time.ts';
import type { State } from '../../shared/types.ts';
import * as preview from '../source.ts';

export { station, ask, look, confirmStart, confirmStop, linkCalendar, places } from '../source.ts';

/** An ordinary day and real nights, with the sky of that moment. The home, the prices and the weather are made up. */
export const NIGHTS = [
  { label: 'Overdag', date: '2026-12-25', hour: 13, day: 'gewoon' },
  { label: 'Vannacht', date: '2026-12-23', hour: 23.5, day: 'nacht' },
  { label: 'Maan bij Jupiter', date: '2026-12-27', hour: 23, day: 'nacht' },
  { label: 'Vallende sterren', date: '2027-01-04', hour: 1, day: 'nacht' },
  { label: 'Mars', date: '2027-02-26', hour: 21, day: 'nacht' },
  { label: 'Zonsverduistering', date: '2027-08-02', hour: 11, day: 'zon' },
  { label: 'Gewone avond', date: '2027-01-08', hour: 22.5, day: 'nacht' },
  { label: 'Bewolkt', date: '2027-01-08', hour: 22.5, day: 'gewoon' }
];
export const chosen = { index: 0 };

function shift<T>(value: T, by: number): T {
  if (typeof value === 'number') return (value > 1e12 ? value + by : value) as T;
  if (Array.isArray(value)) return value.map((v) => shift(v as unknown, by)) as T;
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shift(v as unknown, by)])) as T : value;
}

let started = false;
export async function request(path: string, body?: unknown): Promise<State> {
  const night = NIGHTS[chosen.index]!;
  if (!started) { started = true; await preview.request('/api/demo', { day: night.day, hour: night.hour }); }
  const state = await preview.request(path, body), midnight = startOfDay(Date.parse(`${night.date}T12:00Z`));
  const moved = shift(state, midnight - startOfDay(state.now));
  return { ...moved, now: midnight + localHour(state.now) * HOUR, agenda: [], demo: { ...state.demo!, dated: true } };
}
