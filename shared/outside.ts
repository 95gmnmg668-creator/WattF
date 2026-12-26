import { moment } from './format.ts';
import { HOUR } from './time.ts';
import { showerNote, withoutRain } from './rain.ts';
import type { RainStep, WeatherHour } from './types.ts';

export type Outside = 'ice' | 'thunder' | 'wind' | 'snow' | 'fog' | 'rain' | 'drizzle';
/** Something to know before going outside. From a forecast, so never an official warning. */
export interface WeatherNote { kind: Outside; severe: boolean; text: string }

export const isSnow = ({ code }: WeatherHour) => (code >= 71 && code <= 77) || code === 85 || code === 86;
export const isIce = ({ code }: WeatherHour) => [56, 57, 66, 67].includes(code);

/** How it rains in this hour, or null when it is dry. Limits and sources: docs/weer.md. */
export function rainOf(w: WeatherHour): 'drizzle' | 'rain' | 'heavy' | null {
  const { code, rain } = w, wet = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
  if (isSnow(w) || (rain == null ? !wet : rain < 0.1)) return null;
  if (code === 65 || code === 82 || (rain ?? 0) >= 5) return 'heavy';
  if (code >= 51 && code <= 57) return 'drizzle';
  // less than this is a few drops
  return rain == null || rain >= 0.2 ? 'rain' : null;
}

/** The names the KNMI gives to the mean wind: from force 7, 8 and 9. */
export const windOf = ({ wind }: WeatherHour): 'hard' | 'gale' | 'storm' | null => (wind >= 75 ? 'storm' : wind >= 62 ? 'gale' : wind >= 50 ? 'hard' : null);
/** From here the KNMI speaks of heavy gusts. */
export const heavyGusts = ({ gusts }: WeatherHour) => (gusts ?? 0) >= 75;

interface Sort { kind: Outside; name: string; is: (w: WeatherHour) => boolean }
/** In the order in which they matter. */
const SEVERE: Sort[] = [
  { kind: 'ice', name: 'IJzel', is: isIce },
  { kind: 'wind', name: 'Storm', is: (w) => windOf(w) === 'storm' },
  { kind: 'wind', name: 'Zware windstoten', is: heavyGusts },
  { kind: 'thunder', name: 'Onweer', is: ({ code }) => code >= 95 },
  { kind: 'snow', name: 'Sneeuw', is: isSnow },
  { kind: 'wind', name: 'Stormachtige wind', is: (w) => windOf(w) === 'gale' },
  { kind: 'rain', name: 'Harde regen', is: (w) => rainOf(w) === 'heavy' },
  { kind: 'fog', name: 'Dichte mist', is: ({ sight }) => sight != null && sight < 200 },
  { kind: 'wind', name: 'Harde wind', is: (w) => windOf(w) === 'hard' }
];

interface Spell { start: number; hours: WeatherHour[]; text: string }

/** "vanaf 17:00", "vannacht vanaf 02:00" or, when it goes on now, "tot 17:00". */
function when(hours: WeatherHour[], is: (w: WeatherHour) => boolean, now: number): Spell | null {
  const first = hours.findIndex(is);
  if (first < 0) return null;
  // one hour in between is not yet the end
  const end = hours.findIndex((w, i) => i > first && !is(w) && !(hours[i + 1] && is(hours[i + 1]!)));
  const start = hours[first]!.start, spell = hours.slice(first, end < 0 ? undefined : end);
  return { start, hours: spell, text: start > now ? moment(start, now).replace(/(?=\d\d:)/, 'vanaf ') : end < 0 ? 'de komende uren' : `tot ${moment(hours[end]!.start, now)}` };
}

/**
 * What matters most first, two at most: bad weather in the next 24 hours, and rain or fog in the next 12.
 * Rain per five minutes, when known, is more precise than the hours.
 */
export function weatherNotes(outlook: WeatherHour[], now: number, steps: RainStep[] | null = null): WeatherNote[] {
  const all = outlook.filter((w) => w.start + HOUR > now), hours = steps ? withoutRain(all, steps) : all, shower = steps && showerNote(steps, all, now);
  const near = hours.filter((w) => w.start < now + 12 * HOUR);
  const bad = SEVERE.flatMap((s) => { const w = when(hours, s.is, now); return w ? [{ ...s, ...w }] : []; });
  const first = bad.find((b) => b.start < now + 12 * HOUR) ?? bad[0];
  const rain = when(near, (w) => rainOf(w) != null, now), fog = when(near, ({ code }) => code === 45 || code === 48, now);
  const usual = [
    ...(rain ? [{ kind: rain.hours.some((w) => rainOf(w) !== 'drizzle' && rainOf(w)) ? 'rain' as const : 'drizzle' as const, ...rain }] : []),
    ...(fog ? [{ kind: 'fog' as const, ...fog }] : [])
  ].sort((a, b) => a.start - b.start)
    // says nothing new next to weather that brings it along
    .find((u) => !first || (u.kind === 'fog' ? first.kind !== 'fog' : first.kind === 'wind' || first.kind === 'fog' || u.start < first.start - 2 * HOUR));
  if (shower && (!first || first.start > now + 2 * HOUR || !['snow', 'rain', 'ice'].includes(first.kind))) {
    const bad = first && { kind: first.kind, severe: true, text: `${first.name} ${first.start > now ? 'verwacht ' : ''}${first.text}` };
    return [...(bad ? [bad] : []), shower];
  }
  const name = { rain: 'Regen', drizzle: 'Motregen', fog: 'Mist' };
  return [
    ...(first ? [{ kind: first.kind, severe: true, text: `${first.name} ${first.start > now ? 'verwacht ' : ''}${first.text}` }] : []),
    ...(usual ? [{ kind: usual.kind, severe: false, text: `${name[usual.kind]} ${usual.text}` }] : [])
  ];
}
