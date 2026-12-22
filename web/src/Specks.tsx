import { memo } from 'react';

/**
 * Stars, rain and snow, in the measures of the clock (0 to 540). They stay out of the clock, where they would look
 * like hour marks, and away from the words on the right and the buttons on the left of a tablet.
 */
const SPECKS = Array.from({ length: 420 }, (_, i) => {
  const spread = (step: number) => ((i + 1) * step) % 1;
  return { x: Math.round(spread(0.754878) * 2300 - 700), y: Math.round(spread(0.56984) * 700 - 60), size: spread(0.4142) };
}).filter(({ x, y }) => Math.hypot(x - 270, y - 270) > 268 && !(y > 60 && (x < -50 || x > 560)));

const star = (s: (typeof SPECKS)[number]) => <circle key={`${s.x} ${s.y}`} cx={s.x} cy={s.y} r={(1 + s.size ** 4 * 1.7).toFixed(2)} opacity={(0.35 + s.size * 0.5).toFixed(2)} />;
const drop = (s: (typeof SPECKS)[number]) => <path key={`${s.x} ${s.y}`} d={`M${s.x} ${s.y}l-7 26`} opacity={(0.25 + s.size * 0.3).toFixed(2)} />;
const half = Math.floor(SPECKS.length / 2);

const DRAWN = {
  stars: SPECKS.map(star),
  drizzle: SPECKS.slice(0, half).map(drop),
  // comes on top of the drizzle
  rain: SPECKS.slice(half).map(drop),
  snow: SPECKS.map((s) => <circle key={`${s.x} ${s.y}`} cx={s.x} cy={s.y} r={(2 + s.size * 2.6).toFixed(2)} opacity={(0.35 + s.size * 0.35).toFixed(2)} />)
};
export type SpeckName = keyof typeof DRAWN;

export const Specks = memo(({ name, opacity }: { name: SpeckName; opacity: number }) => <g className={`specks ${name}`} style={{ opacity }}>{DRAWN[name]}</g>);
