import { moonPhase } from '../../shared/moon.ts';

/** The moon as full as it is on that date, with the dark part just visible. */
export function Moon({ date, r }: { date: number; r: number }) {
  const { lit, growing } = moonPhase(date), edge = (r * Math.abs(1 - 2 * lit)).toFixed(2);
  return (
    <g fill="#e9edf6" data-lit={lit.toFixed(2)}>
      <circle r={r} opacity="0.14" />
      <path transform={growing ? undefined : 'scale(-1 1)'} d={`M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${edge} ${r} 0 0 ${lit > 0.5 ? 1 : 0} 0 ${-r}Z`} />
      {/* craters, or a full moon looks like a pale sun */}
      <g fill="#161a26" opacity="0.16"><circle cx={-r * 0.3} cy={-r * 0.32} r={r * 0.24} /><circle cx={r * 0.36} cy={r * 0.08} r={r * 0.17} /><circle cx={-r * 0.12} cy={r * 0.48} r={r * 0.2} /></g>
    </g>
  );
}
