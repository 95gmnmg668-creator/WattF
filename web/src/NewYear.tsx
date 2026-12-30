import type { CSSProperties } from 'react';
import type { State } from '../../shared/types.ts';
import { House } from './House.tsx';

const C = 270, R = 215;

/** Lines from the middle outwards. Along each of them a spark flies away. */
const rays = (count: number, size: number, turn = 0) => Array.from({ length: count }, (_, i) => {
  const a = ((i + turn) / count) * 2 * Math.PI, x = Math.sin(a), y = -Math.cos(a);
  return `M${(x * 8).toFixed(1)} ${(y * 8).toFixed(1)}L${(x * size).toFixed(1)} ${(y * size).toFixed(1)}`;
}).join('');

/** In the measures of the clock. The first ones burst exactly at midnight, and a phone shows only those near the middle. */
const SHOTS = [
  { x: 120, y: 90, size: 105, color: '#ffd980', wait: 0 }, { x: 430, y: 70, size: 90, color: '#ff9db0', wait: 0.25 }, { x: -130, y: 170, size: 105, color: '#7cc8ff', wait: 0.5 },
  { x: 720, y: 150, size: 125, color: '#ffd980', wait: 0.7 }, { x: 275, y: 60, size: 115, color: '#a5e8c0', wait: 1.6 }, { x: 40, y: 390, size: 75, color: '#ff9db0', wait: 2.1 },
  { x: 510, y: 380, size: 80, color: '#7cc8ff', wait: 2.6 }, { x: -110, y: 40, size: 85, color: '#a5e8c0', wait: 3 }, { x: 640, y: 20, size: 90, color: '#ff9db0', wait: 3.4 }
];

export const Fireworks = () => (
  <svg className="scene fireworks" aria-hidden="true" viewBox="0 0 540 540">
    {SHOTS.map(({ x, y, size, color, wait }) => (
      <g key={`${x} ${y}`} transform={`translate(${x} ${y})`} stroke={color} style={{ '--wait': `${wait}s` } as CSSProperties}>
        <path className="rise" pathLength={1} d="M0 260V0" />
        <path className="burst" pathLength={18} d={rays(18, size)} />
        <path className="burst" pathLength={10} d={rays(10, size * 0.55, 0.5)} />
      </g>
    ))}
  </svg>
);

/** The clock becomes a fuse. Its spark goes round like a second hand and reaches the 12 at midnight. */
export function NewYear({ state, left, year }: { state: State; left: number; year: number }) {
  return (
    <div className="now eve">
      <div className="dial">
        <House state={state} seen={null} labels={[]} />
        {left > 0 ? (
          <svg role="timer" aria-label={`Nog ${left} ${left === 1 ? 'seconde' : 'seconden'} tot ${year}`} viewBox="0 0 540 540">
            <circle className="burnt" cx={C} cy={C} r={R} />
            {/* where they will be at the end of this second */}
            <circle className="fuse" cx={C} cy={C} r={R} transform={`translate(${C} ${C}) scale(-1 1) rotate(-90) translate(${-C} ${-C})`} pathLength={60} strokeDasharray={`${left - 1} 60`} />
            <g className="spark" style={{ transform: `rotate(${(61 - left) * 6}deg)` }}>
              <g transform={`translate(${C} ${C - R})`}><circle r="22" opacity="0.25" /><path d={rays(8, 24)} /><circle r="8" /></g>
            </g>
            <text x={C} y="130" className="soon">Bijna {year}</text>
            <text key={left} x={C} y={left > 10 ? 350 : 378} className={left > 10 ? 'count' : 'count last'}>{left}</text>
          </svg>
        ) : (
          <>
            <Fireworks />
            <svg role="img" aria-label={`Gelukkig nieuwjaar, het is ${year}`} viewBox="0 0 540 540">
              <text x={C} y="176" className="wish">Gelukkig nieuwjaar</text>
              <text x={C} y="342" className="year">{year}</text>
            </svg>
          </>
        )}
      </div>
    </div>
  );
}
