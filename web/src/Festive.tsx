import { memo, useEffect, useState } from 'react';
import type { Holiday } from '../../shared/holidays.ts';

/** Small lights with a glow, which only shows in the dark. */
const bulbs = (spots: [x: number, y: number][], r: number) => spots.map(([x, y]) => <g key={`${x} ${y}`} className="fairy"><circle className="glow" cx={x} cy={y} r={r * 2.4} /><circle cx={x} cy={y} r={r} /></g>);

/** Evenly spread between two places, just below the line. */
const along = ([x, y]: [number, number], [x2, y2]: [number, number], count: number) => Array.from({ length: count }, (_, i): [number, number] => {
  const part = (i + 0.5) / count;
  return [Math.round(x + (x2 - x) * part), Math.round(y + (y2 - y) * part + 3)];
});
const ROOF = [...along([-54, 578], [10, 478], 6), ...along([10, 478], [72, 578], 6), ...along([72, 578], [222, 578], 8)];
const TREE: [number, number][] = [[-3, -106], [9, -95], [-14, -82], [4, -76], [20, -68], [-24, -56], [-4, -50], [15, -43], [-31, -27], [-12, -24], [8, -19], [31, -25]];

const Saint = () => (
  // small enough to fit between the roof and the label with the price at eight o'clock
  <g className="saint" transform="translate(3 478) scale(1.03)">
    <path className="leg back" d="M31 -38L34 -18L31 -3M62 -36L61 -18L62 -3" /><path className="leg" d="M24 -40L20 -20L23 -3M67 -38L77 -24L71 -12" />
    <path fill="#aeb7c6" d="M19 -50Q6 -46 9 -20Q17 -28 21 -42Z" />
    <path fill="#eef1f6" d="M18 -42Q17 -56 32 -55L58 -54Q68 -60 74 -76L78 -87L84 -78L97 -65Q98 -59 92 -59L83 -62Q80 -48 73 -38Q66 -30 52 -31L32 -30Q20 -31 18 -42Z" />
    <path fill="#aeb7c6" d="M76 -79Q64 -74 60 -55Q69 -60 78 -74Z" /><circle cx="85" cy="-71" r="1.5" fill="#2a2f3a" />
    <path className="line" stroke="#8a5a3a" strokeWidth="1.8" d="M84 -62L66 -52M91 -66L86 -61" />
    <path className="line" stroke="#e8b93f" strokeWidth="2.8" d="M68 -48V-106Q68 -114 75 -114T80 -107T73 -104" />
    <path fill="#c8323a" d="M41 -82Q28 -60 18 -40Q34 -26 56 -33Q62 -60 54 -82Z" /><path fill="#f4f1ea" d="M50 -82L55 -34L50 -32Q48 -60 44 -82Z" />
    <path className="line" stroke="#a8262f" strokeWidth="7" d="M49 -75L67 -66" /><circle cx="68" cy="-65" r="3.4" fill="#f4f1ea" />
    <circle cx="49" cy="-88" r="6.5" fill="#efc7a5" /><path fill="#fff" d="M42 -88Q42 -70 52 -70Q58 -76 56 -87Q50 -82 42 -88Z" />
    <path fill="#c8323a" d="M41 -91L39 -102L49 -115L59 -102L57 -91Z" /><path className="line" stroke="#e8b93f" strokeWidth="2.5" d="M49 -111V-92M43 -101H55M41 -92H57" />
  </g>
);

const Sack = () => (
  <g>
    <path fill="#c8323a" d="M84 620l9 -9l11 3l3 10z" /><path fill="#5f86c4" d="M106 624v-13h14v13z" /><path className="line" stroke="#f4f1ea" strokeWidth="2.5" d="M113 611v13" />
    <path fill="#a98558" d="M80 622Q70 656 84 657H118Q132 656 124 622Q102 614 80 622Z" /><path className="line" stroke="#7d5f3b" strokeWidth="3.5" d="M79 624Q102 632 125 624" />
  </g>
);

/** What hangs on and stands by the house, in its own measures. The windows and the lamps on the wall keep telling which lamps are really on. */
export const OnHouse = memo(({ feast }: { feast: Holiday }) => {
  if (feast === 'sinterklaas') return <><Saint /><Sack /></>;
  if (feast === 'kerst') return <>{bulbs(ROOF, 2.9)}<circle cx="38" cy="622" r="7.5" fill="none" stroke="#4d9a72" strokeWidth="5" /><path fill="#d8404a" d="M38 631l-5 6h10z" /></>;
  return null;
});

const EGGS: [x: number, y: number, size: number, shell: string, stripe: string, tilt: number][] = [
  [338, 638, 1, '#f3c6d3', '#d9728f', 12], [226, 640, 1.2, '#bfe0f2', '#4f93c4', -14], [250, 643, 1, '#fbe3a0', '#dd9a3c', 10],
  [424, 642, 1.1, '#d6c8f0', '#8b6cc7', 16], [486, 643, 0.9, '#fbe3a0', '#d9728f', -10], [150, 643, 0.9, '#f3c6d3', '#8b6cc7', 18]
];

/** What stands on the ground close by. */
export const OnGround = memo(({ feast }: { feast: Holiday }) => {
  if (feast === 'kerst') return (
    <g className="fir" transform="translate(306 652)">
      <path fill="#3b2c24" d="M-5 -16h10v16h-10z" /><path fill="#2b6350" d="M0 -128L24 -92H14L36 -60H22L46 -14H-46L-22 -60H-36L-14 -92H-24Z" />
      {bulbs(TREE, 2.5)}
      <g className="fairy"><circle className="glow" cy="-131" r="17" /><path d="M0 -143L3.2 -135L11.5 -134.5L5 -129L7.2 -121L0 -125.5L-7.2 -121L-5 -129L-11.5 -134.5L-3.2 -135Z" /></g>
    </g>
  );
  if (feast === 'pasen') return (
    <g className="easter">
      <g className="hare" transform="translate(296 640)">
        <circle cx="-20" cy="-9" r="5" fill="#fbf6ee" />
        <path fill="#c9a27a" d="M-19 0Q-23 -25 -3 -29Q11 -28 13 0ZM6 -39Q-4 -60 3 -67Q11 -60 11 -40ZM12 -41Q11 -64 19 -67Q24 -58 17 -39Z" /><circle cx="12" cy="-33" r="9.5" fill="#c9a27a" />
        <path fill="#e7b9a6" d="M14 -45Q14 -58 18 -61Q20 -54 16 -43Z" /><circle cx="15" cy="-35" r="1.5" fill="#3a2a1e" /><path fill="#b88f66" d="M4 0Q4 -10 13 -9Q18 -5 18 0Z" />
      </g>
      {EGGS.map(([x, y, size, shell, stripe, tilt]) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${tilt}) scale(${size})`}><path fill={shell} d="M0 -14C7 -14 10 -4 10 1A10 10 0 0 1 -10 1C-10 -4 -7 -14 0 -14Z" /><path className="line" stroke={stripe} strokeWidth="2.6" d="M-8.5 -3L-5 -6L0 -2L5 -6L8.5 -3" /></g>
      ))}
    </g>
  );
  return null;
});

const Reindeer = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path className="line" stroke="#8f6540" strokeWidth="3" d="M5 -15L-3 -8L-9 -9M9 -14L4 -5L-2 -3M27 -15L35 -10L41 -13M25 -14L32 -5L38 -5" />
    <path className="line" stroke="#d9c2a0" strokeWidth="1.8" d="M34 -36L31 -45L25 -48M31 -45L34 -51M36 -36L39 -45L45 -47M39 -45L38 -51" />
    <path fill="#b98a5c" d="M0 -16Q0 -24 9 -24L24 -23Q29 -26 31 -33L36 -38L46 -31L44 -27L37 -28Q35 -18 29 -13L8 -12Q0 -11 0 -16Z" /><circle cx="2" cy="-22" r="2.5" fill="#f4f1ea" />
    <path className="line" stroke="#c8323a" strokeWidth="2.6" d="M29 -27L36 -24" /><circle cx="37.5" cy="-33" r="1" fill="#2a2f3a" />
  </g>
);

const EVERY = 10 * 60_000;

/** Father Christmas, who flies over the clock every ten minutes. Not for who wants a screen without movement. */
export function Sleigh() {
  const [flying, setFlying] = useState(false);
  useEffect(() => {
    if (flying || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setTimeout(() => setFlying(true), EVERY - (Date.now() % EVERY));
    return () => clearTimeout(timer);
  }, [flying]);
  if (!flying) return null;
  return (
    <g className="sleigh" onAnimationEnd={() => setFlying(false)}>
      <g className="sway">
        <path className="line" stroke="#8a5a3a" strokeWidth="1.4" d="M34 -25Q70 -14 99 -23M34 -25Q100 -12 156 -28" />
        <Reindeer x={72} y={-3} /><Reindeer x={128} y={-8} />
        <path className="line" stroke="#e8b93f" strokeWidth="2.6" d="M-2 0H46Q56 0 56 -8M10 -9V0M38 -9V0" />
        <path fill="#a98558" d="M-2 -18Q-10 -42 6 -44Q20 -42 16 -18Z" />
        <path fill="#c8323a" d="M17 -14Q14 -38 27 -38Q39 -36 38 -14Z" /><path className="line" stroke="#c8323a" strokeWidth="5" d="M29 -31L36 -25" />
        <circle cx="28" cy="-42" r="5.5" fill="#efc7a5" /><path fill="#fff" d="M22 -42Q22 -29 30 -29Q36 -33 34 -41Q28 -37 22 -42Z" />
        <path fill="#c8323a" d="M22 -45Q23 -56 13 -55Q24 -62 34 -45Z" /><path className="line" stroke="#fff" strokeWidth="3" d="M22.5 -45.5H34" /><circle cx="13" cy="-54" r="2.8" fill="#fff" />
        <path fill="#9c2530" d="M-8 -32Q-6 -6 10 -6H40Q54 -6 54 -28Q46 -16 34 -18H10Q0 -20 -8 -32Z" />
      </g>
    </g>
  );
}
