import { memo } from 'react';
import { HOUR, localHour } from '../../shared/time.ts';
import type { State, WeatherHour } from '../../shared/types.ts';

/** Now, or a later hour that someone is looking at. */
export interface Moment extends Pick<State, 'now' | 'weather'> {
  /** Height of the sun: 0 at its highest, -1 when it rises, 1 when it sets. */
  sun: number;
  /** The same for the moon, which comes up when the sun is gone. */
  moon: number;
  /** The date for the phase of the moon. Example days have a made-up date, so those use today's moon. */
  date: number;
  /** Just after sunrise or in the last hour and a half before the first dark hour. */
  low: boolean;
}

export function momentAt(state: State, seen: number | null): Moment {
  const later = seen == null ? undefined : state.outlook.find((w) => w.start === seen);
  const now = later?.start ?? state.now, hour = localHour(now);
  // the sun is highest at about 12:40, and an hour later on the clock in summer time
  const noon = localHour(Math.floor(now / (24 * HOUR)) * 24 * HOUR + 12 * HOUR) - 0.35;
  const night = state.outlook.find((w, i) => !w.isDay && state.outlook[i - 1]?.isDay), dusk = night ? localHour(night.start) : noon + 6;
  const half = Math.min(9, Math.max(3, dusk - noon));
  // a later hour shows where the sun ends up in it, so in the last hour of the day it touches the hills
  const at = hour + (later ? 0.8 : 0), middle = noon + 12;
  return { now, weather: later ?? state.weather, sun: (at - noon) / half, moon: ((at < noon ? at + 24 : at) - middle) / (12 - half), date: state.demo?.day && !state.demo.dated ? Date.now() + now - state.now : now, low: hour > dusk - 1.6 || hour < noon - half + 1.1 };
}

export type Look = 'night' | 'clear' | 'partly' | 'low' | 'cloudy' | 'fog' | 'rain' | 'snow';

/** How much of the sky is covered, from 0 to 1. Without measured cover the weather code gives a rough idea. */
export function coverOf(weather: WeatherHour | null | undefined): number {
  if (!weather) return 1;
  // the weather codes for drizzle, rain and snow do not come from an open sky
  const least = weather.code >= 51 ? 0.75 : 0;
  return Math.max(least, weather.cover ?? ([0, 0.25, 0.6][weather.code] ?? 1));
}

export const isWet = (code: number) => (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;

/** What it looks like outside, from the WMO weather code and how much of the sky is covered. */
export function lookOutside({ weather, now, low }: Moment): Look {
  const hour = localHour(now), code = weather?.code ?? 0;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 51) return 'rain';
  if (weather ? !weather.isDay : hour >= 21 || hour < 6) return 'night';
  // without weather there is nothing to show by day
  if (!weather) return 'cloudy';
  const cover = coverOf(weather);
  return code >= 45 ? 'fog' : cover >= 0.85 ? 'cloudy' : low ? 'low' : cover >= 0.4 ? 'partly' : 'clear';
}

/** How well the stars can be seen, from 0 to 1. Under a cloudy sky or in fog there are none. */
export function starlight(moment: Moment): number {
  const code = moment.weather?.code ?? 0;
  if (lookOutside(moment) !== 'night' || code === 45 || code === 48) return 0;
  return Math.min(1, Math.max(0, (0.9 - coverOf(moment.weather)) / 0.4));
}

/** What is left of the sun or the moon, from 0 to 1: the disc itself, and the light around it. */
interface Light { disc: number; glow: number }
const DARK: Light = { disc: 0, glow: 0 };

function throughClouds(moment: Moment): Light {
  const code = moment.weather!.code;
  if (code === 45 || code === 48) return { disc: 0.22, glow: 0.8 };
  if (code >= 51) return { disc: 0.12, glow: 0.6 };
  // clear up to half cover, then slowly less
  return { disc: Math.min(1, 1 - (coverOf(moment.weather) - 0.5) * 1.3), glow: 1 };
}

/**
 * By day the place of the sun can always be found, because it also shows how long the day still lasts.
 * Behind a closed sky only a soft glow remains.
 */
export const sunlight = (moment: Moment): Light => (moment.weather?.isDay ? throughClouds(moment) : DARK);

/** At night the moon shines through the clouds in the same way. The stars do not. */
export const moonlight = (moment: Moment): Light => (moment.weather && !moment.weather.isDay ? throughClouds(moment) : DARK);

interface Cloud { x: number; y: number; w: number }

/** Each group appears when the sky is covered more than `from`, so light, half and heavy cloud all look different. */
const CLOUDS: { from: number; clouds: Cloud[] }[] = [
  { from: 0.08, clouds: [{ x: 66, y: 5, w: 12 }] },
  { from: 0.25, clouds: [{ x: -5, y: 13, w: 14 }] },
  { from: 0.45, clouds: [{ x: 28, y: -5, w: 19 }, { x: 78, y: 27, w: 15 }] },
  { from: 0.65, clouds: [{ x: 50, y: 16, w: 21 }, { x: 4, y: 33, w: 17 }] },
  { from: 0.85, clouds: [{ x: -14, y: -12, w: 27 }, { x: 42, y: -13, w: 29 }, { x: 84, y: -7, w: 25 }] }
];

/** Drawn once and always present. Only its opacity changes, which a phone can do without drawing again. */
const Clouds = memo(({ group, on }: { group: number; on: boolean }) => (
  <svg className="layer clouds" style={{ opacity: on ? 1 : 0 }} data-on={on || undefined}>
    {CLOUDS[group]!.clouds.map((c) => (
      <svg key={c.x} x={`${c.x}%`} y={`${c.y}%`} width={`${c.w}rem`} height={`${c.w * 0.68}rem`} viewBox="-25 -20 50 34"><path d="M-14 14a10 10 0 0 1-1-20 14 14 0 0 1 27-2 11 11 0 0 1 2 22z" /></svg>
    ))}
  </svg>
));

const Fog = memo(({ on }: { on: boolean }) => (
  <svg className="layer fog" style={{ opacity: on ? 1 : 0 }}>{[6, 27, 48, 69, 90].map((y, i) => <rect key={y} x={i % 2 ? '-10%' : '22%'} y={`${y}%`} width="88%" height="2.75rem" rx="1.375rem" />)}</svg>
));

/** A quiet, flat background that follows the weather. */
export function Sky({ moment }: { moment: Moment }) {
  const look = lookOutside(moment), code = moment.weather?.code ?? 0, fog = code === 45 || code === 48, cover = moment.weather && !fog ? coverOf(moment.weather) : 0;
  return (
    <>
      <div className="sky" aria-hidden="true" data-look={look} data-cover={Math.round(cover * 100)} />
      {/* in front of the stars, which the clock draws */}
      <div className="air" aria-hidden="true">
        {/* clouds at the same depth melt into one flat shape */}
        {[0, 1].map((depth) => (
          <div key={depth} className={`layer depth ${depth ? 'close' : ''}`}>{CLOUDS.map(({ from }, i) => i % 2 === depth && <Clouds key={from} group={i} on={cover > from} />)}</div>
        ))}
        <Fog on={fog} />
      </div>
    </>
  );
}
