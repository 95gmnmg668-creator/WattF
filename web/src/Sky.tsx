import { memo, useEffect, useState } from 'react';
import { localHour } from '../../shared/time.ts';
import type { State } from '../../shared/types.ts';

/** Now, or a later hour that someone is looking at. */
export type Moment = Pick<State, 'now' | 'weather'>;

type Look = 'night' | 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'snow';

/** What it looks like outside, from the WMO weather code. */
export function lookOutside({ weather, now }: Moment): Look {
  const hour = localHour(now), code = weather?.code ?? 0;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 51) return 'rain';
  if (weather ? !weather.isDay : hour >= 21 || hour < 6) return 'night';
  // without weather there is nothing to show by day
  if (!weather) return 'cloudy';
  return code >= 45 ? 'fog' : code >= 3 ? 'cloudy' : code === 2 ? 'partly' : 'clear';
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

/** Moves from left to right during the day, highest in the middle. */
function sunAt(hour: number): string {
  const t = Math.min(1, Math.max(0, (hour - 6) / 15));
  return `translate(${5 + 90 * t}%, ${85 - 75 * Math.sin(Math.PI * t)}%)`;
}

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
      <div className="layer" style={{ opacity: look === 'clear' || look === 'partly' ? 1 : 0 }}><div className="sun" style={{ transform: sunAt(localHour(moment.now)) }}><i /></div></div>
      {(Object.keys(LAYERS) as Name[]).map((name) => <Layer key={name} name={name} on={shown[name]} />)}
      <div className="ground" />
    </div>
  );
}
