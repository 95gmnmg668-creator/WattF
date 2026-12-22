import { localHour } from '../../shared/time.ts';
import type { State } from '../../shared/types.ts';

/** Always the same sky: a fixed series of numbers that looks random. */
const STARS = Array.from({ length: 80 }, (_, i) => {
  const spread = (step: number) => ((i + 1) * step) % 1, size = spread(0.4142);
  return { x: spread(0.754878) * 100, y: spread(0.56984) * 100, r: 0.05 + size ** 4 * 0.08, light: 0.35 + size * 0.5 };
});

function isNight({ weather, now }: State): boolean {
  const hour = localHour(now);
  return weather ? !weather.isDay : hour >= 21 || hour < 6;
}

/** Stars behind the clock while it is dark outside, fewer when there are clouds. */
export function Stars({ state }: { state: State }) {
  if (!isNight(state)) return null;
  const clear = !state.weather || state.weather.code <= 2;
  return (
    <svg className="stars" aria-hidden="true">
      {STARS.slice(0, clear ? 80 : 45).map((s) => <circle key={s.x} cx={`${s.x}%`} cy={`${s.y}%`} r={`${s.r}rem`} opacity={s.light} />)}
    </svg>
  );
}
