import { z } from 'zod';
import type { Place } from '../../shared/places.ts';
import { HOUR, localDate } from '../../shared/time.ts';
import { getJson } from './http.ts';

const schema = z.object({ hourly: z.object({ time: z.array(z.number()), temperature_2m: z.array(z.number().nullable()) }) });

/** The average temperature of each local day in a month such as "2026-11". Fails as long as part of a day is not known. */
export function daysOf(month: string, time: number[], temperature: (number | null)[]): number[] {
  const days = new Map<string, number[]>(), length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  time.forEach((t, i) => {
    const date = localDate(t * 1000), value = temperature[i];
    if (date.startsWith(month) && value != null) days.set(date, [...(days.get(date) ?? []), value]);
  });
  // a day has 23 hours when the clock goes forward
  if (days.size < length || [...days.values()].some((d) => d.length < 23)) throw new Error('het weer van die maand is nog niet compleet');
  return [...days.values()].map((d) => d.reduce((a, b) => a + b, 0) / d.length);
}

/** Outside temperatures of a past month, by Open-Meteo.com, CC BY 4.0. */
export async function fetchMonth(place: Place, month: string): Promise<number[]> {
  // local days begin before those of UTC
  const first = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1), last = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0), date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const query = new URLSearchParams({ latitude: String(place.lat), longitude: String(place.lon), start_date: date(first - 24 * HOUR), end_date: date(last), hourly: 'temperature_2m', timeformat: 'unixtime', timezone: 'UTC' });
  const { hourly } = schema.parse(await getJson(`https://archive-api.open-meteo.com/v1/archive?${query}`));
  return daysOf(month, hourly.time, hourly.temperature_2m);
}
