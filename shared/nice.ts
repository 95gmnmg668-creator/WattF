import { rainOf } from './outside.ts';
import { HOUR, localHour, startOfDay } from './time.ts';
import type { WeatherHour } from './types.ts';

/** A wink on days that are too nice to stay inside. */
export interface NiceDay { id: 'weekend' | 'beach' | 'work'; title: string; text: string; button: string }

/** Warm, dry, sunny and little wind. Own choice: docs/weer.md. */
const lovely = (w: WeatherHour) => w.temperature >= 23 && w.temperature <= 33 && w.code <= 2 && rainOf(w) == null && w.wind < 29;

/** The warmest hour of a day that is nice all afternoon, from `now` on. null for any other day. */
function warmest(weather: WeatherHour[], midnight: number, now: number): number | null {
  const hours = weather.filter((w) => w.start + HOUR > now && w.start >= midnight + 11 * HOUR && w.start < midnight + 17 * HOUR);
  return hours.length >= 2 && hours.every(lovely) ? Math.round(Math.max(...hours.map((w) => w.temperature))) : null;
}

export function niceDay(now: number, weather: WeatherHour[]): NiceDay | null {
  const hour = localHour(now), midnight = startOfDay(now), weekday = new Date(midnight + 12 * HOUR).getUTCDay();
  if (hour < 8 || hour >= 21) return null;
  if (weekday === 4 || weekday === 5) {
    const [saturday, sunday] = [6, 7].map((d) => warmest(weather, startOfDay(now, d - weekday), now));
    if (saturday != null && sunday != null) return { id: 'weekend', title: 'Tijd voor een weekendje weg?', text: `Het blijft droog en zonnig, met zaterdag ${saturday} en zondag ${sunday} graden.`, button: 'Goed idee' };
  }
  const today = warmest(weather, midnight, now);
  if (today == null) return null;
  const text = `Het wordt vandaag ${today} graden, met veel zon.`;
  return weekday === 0 || weekday === 6 ? { id: 'beach', title: 'Even op het strand gaan liggen?', text, button: 'Ik ga al' } : { id: 'work', title: 'Strandweer. Of moet je weer werken?', text, button: 'Helaas' };
}
