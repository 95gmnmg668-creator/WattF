import { memo, useEffect, useState } from 'react';
import { HOUR, localHour } from '../../shared/time.ts';
import type { State } from '../../shared/types.ts';

/** Now, or a later hour that someone is looking at. */
export interface Moment extends Pick<State, 'now' | 'weather'> {
  /** Height of the sun: 0 at its highest, -1 when it rises, 1 when it sets. */
  sun: number;
  /** The same for the moon, which comes up when the sun is gone. */
  moon: number;
  /** The date for the phase of the moon. Example days have a made-up date, so those use today's moon. */
  date: number;
  /** Just after sunrise or in the last two hours before sunset. */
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
  return { now, weather: later ?? state.weather, sun: (at - noon) / half, moon: ((at < noon ? at + 24 : at) - middle) / (12 - half), date: state.demo?.day ? Date.now() + now - state.now : now, low: hour > dusk - 2.1 || hour < noon - half + 1.1 };
}

type Look = 'night' | 'clear' | 'partly' | 'low' | 'cloudy' | 'fog' | 'rain' | 'snow';

/** What it looks like outside, from the WMO weather code. */
export function lookOutside({ weather, now, low }: Moment): Look {
  const hour = localHour(now), code = weather?.code ?? 0;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 51) return 'rain';
  if (weather ? !weather.isDay : hour >= 21 || hour < 6) return 'night';
  // without weather there is nothing to show by day
  if (!weather) return 'cloudy';
  return code >= 45 ? 'fog' : code >= 3 ? 'cloudy' : low ? 'low' : code === 2 ? 'partly' : 'clear';
}

/** Always the same places: a fixed series of numbers that looks random. */
const SPECKS = Array.from({ length: 80 }, (_, i) => {
  const spread = (step: number) => ((i + 1) * step) % 1;
  return { x: spread(0.754878) * 100, y: spread(0.56984) * 100, size: spread(0.4142) };
});

const CLOUDS = [{ x: 3, y: 4, w: 17 }, { x: 60, y: -5, w: 24 }, { x: 72, y: 74, w: 20 }, { x: 18, y: 80, w: 13 }];

const star = (s: (typeof SPECKS)[number]) => <circle key={s.x} cx={`${s.x}%`} cy={`${s.y}%`} r={`${0.05 + s.size ** 4 * 0.08}rem`} opacity={0.35 + s.size * 0.5} />;

/** Drawn once and always present. Only their opacity changes, which a phone can do without drawing again. */
const LAYERS = {
  stars: SPECKS.slice(0, 45).map(star),
  // only with a clear sky
  moreStars: SPECKS.slice(45).map(star),
  clouds: CLOUDS.map((c) => (
    <svg key={c.x} x={`${c.x}%`} y={`${c.y}%`} width={`${c.w}rem`} height={`${c.w * 0.68}rem`} viewBox="-25 -20 50 34"><path d="M-14 14a10 10 0 0 1-1-20 14 14 0 0 1 27-2 11 11 0 0 1 2 22z" /></svg>
  )),
  fog: [6, 27, 48, 69, 90].map((y, i) => <rect key={y} x={i % 2 ? '-10%' : '22%'} y={`${y}%`} width="88%" height="2.75rem" rx="1.375rem" />),
  rain: SPECKS.slice(0, 60).map((s) => <svg key={s.x} x={`${s.x}%`} y={`${s.y}%`} width="1rem" height="2rem" viewBox="0 0 16 32"><path d="M9 2L3 24" opacity={0.2 + s.size * 0.25} /></svg>),
  snow: SPECKS.slice(0, 60).map((s) => <circle key={s.x} cx={`${s.x}%`} cy={`${s.y}%`} r={`${0.1 + s.size * 0.14}rem`} opacity={0.3 + s.size * 0.3} />)
};
type Name = keyof typeof LAYERS;

const Layer = memo(({ name, on }: { name: Name; on: boolean }) => <svg className={`layer ${name}`} style={{ opacity: on ? 1 : 0 }}>{LAYERS[name]}</svg>);

/** How long one kind of weather takes to become another; the same as in style.css. */
const FADE = 900;

/** A quiet, flat background that follows the weather. */
export function Sky({ moment }: { moment: Moment }) {
  const look = lookOutside(moment), clear = (moment.weather?.code ?? 0) <= 2;
  const [settled, setSettled] = useState(look);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(look), FADE);
    return () => clearTimeout(timer);
  }, [look]);
  const shown: Record<Name, boolean> = {
    stars: look === 'night', moreStars: look === 'night' && clear, clouds: look === 'partly' || look === 'cloudy', fog: look === 'fog', rain: look === 'rain', snow: look === 'snow'
  };
  return (
    <div className="sky" aria-hidden="true" data-look={look} data-settled={settled === look || undefined}>
      {(Object.keys(LAYERS) as Name[]).map((name) => <Layer key={name} name={name} on={shown[name]} />)}
    </div>
  );
}
