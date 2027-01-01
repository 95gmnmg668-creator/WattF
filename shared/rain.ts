import { moment } from './format.ts';
import { isIce, isSnow, rainOf, type WeatherNote } from './outside.ts';
import { HOUR } from './time.ts';
import type { RainStep, WeatherHour } from './types.ts';

const MINUTE = 60_000;
export const STEP = 5 * MINUTE;
/** In mm per hour. Below the first nobody notices, from the last on it pours. Own choices: docs/weer.md. */
export const WET = 0.1, LIGHT = 0.5, POURS = 10;
/** A shower that takes a break this short goes on. */
const BREAK = 2;

interface Shower { from: number; /** null when it goes on past what is known. */ to: number | null; peak: number }

/** The first shower ahead, or the one that falls now. */
export function showerIn(steps: RainStep[], now: number): Shower | null {
  const ahead = steps.filter((s) => s.start + STEP > now);
  for (let i = 0; i < ahead.length; i++) {
    if (ahead[i]!.mm < WET) continue;
    let last = i;
    for (let j = i + 1; j < ahead.length && j - last <= BREAK + 1; j++) if (ahead[j]!.mm >= WET) last = j;
    const peak = Math.max(...ahead.slice(i, last + 1).map((s) => s.mm));
    // a few drops for five minutes are not worth a line
    if (last === i && peak < LIGHT) continue;
    return { from: ahead[i]!.start, to: last >= ahead.length - 1 ? null : ahead[last]!.start + STEP, peak };
  }
  return null;
}

/** "Regen over 10 minuten, tot 14:35". What comes after the known steps is told by the hours. */
export function showerNote(steps: RainStep[], hours: WeatherHour[], now: number): WeatherNote | null {
  const shower = showerIn(steps, now);
  if (!shower) return null;
  const { from, to, peak } = shower, hour = hours.find((w) => from >= w.start && from < w.start + HOUR), snow = !!hour && isSnow(hour);
  const name = snow ? 'Sneeuw' : peak >= POURS ? 'Harde regen' : peak < LIGHT ? 'Lichte regen' : 'Regen';
  const known = steps.at(-1)!.start + STEP, later = hours.filter((w) => w.start + HOUR > known), wet = (w: WeatherHour) => isSnow(w) || rainOf(w) != null;
  const dry = later.length && wet(later[0]!) ? later.find((w) => !wet(w))?.start : undefined, end = to ?? dry;
  const minutes = Math.round((from - now) / STEP) * 5, text = from <= now ? '' : minutes < 5 ? ' over een paar minuten' : minutes <= 60 ? ` over ${minutes} minuten` : ` ${moment(from, now).replace(/(?=\d\d:)/, 'vanaf ')}`;
  const until = end == null ? (text ? '' : ' de komende uren') : `${text && ','} tot ${moment(end, now)}`;
  return { kind: snow ? 'snow' : peak < LIGHT ? 'drizzle' : 'rain', severe: !snow && peak >= POURS, text: `${name}${text}${until}` };
}

/** The hours, dry where the steps of five minutes say more precisely when it rains. */
export function withoutRain(hours: WeatherHour[], steps: RainStep[]): WeatherHour[] {
  const known = steps.at(-1)!.start + STEP;
  return hours.map((w) => (w.start + HOUR <= known && rainOf(w) && w.code < 95 ? { ...w, rain: 0 } : w));
}

/** The weather of this hour as it is at this moment. */
export function rainNow(w: WeatherHour, steps: RainStep[], now: number): WeatherHour {
  const step = steps.find((s) => now >= s.start && now < s.start + STEP);
  if (!step || w.code >= 95 || isIce(w)) return w;
  if (step.mm < WET) return rainOf(w) || isSnow(w) ? { ...w, rain: 0, code: 3 } : w;
  if (isSnow(w)) return { ...w, rain: step.mm };
  // the limit for heavy rain in an hour is lower than for a shower of a few minutes
  return { ...w, rain: step.mm >= POURS ? step.mm : Math.min(4.9, step.mm), code: step.mm >= POURS ? 65 : step.mm < LIGHT ? 51 : 61 };
}

/** From here an umbrella is worth taking: in mm per hour for five minutes, and in mm for a whole hour. Gusts in km/h turn it inside out. Own choices: docs/weer.md. */
const SOAKS = 5, SOAKS_HOUR = 2, FLIPS = 60;

/** Whether it rains hard now or within two hours, and if the wind leaves an umbrella whole. Per five minutes when that is known, or else by the hour. */
export function umbrella(hours: WeatherHour[], steps: RainStep[] | null, now: number): 'open' | 'blown' | null {
  const end = now + 2 * HOUR, near = hours.filter((w) => w.start + HOUR > now && w.start < end);
  const soaked = near.filter((w) => !isSnow(w) && (steps
    ? steps.some((s) => s.start + STEP > now && s.start < end && s.start >= w.start && s.start < w.start + HOUR && s.mm >= SOAKS)
    : rainOf(w) === 'heavy' || (rainOf(w) != null && (w.rain ?? 0) >= SOAKS_HOUR)));
  return !soaked.length ? null : soaked.some((w) => (w.gusts ?? 0) >= FLIPS || w.wind >= FLIPS) ? 'blown' : 'open';
}
