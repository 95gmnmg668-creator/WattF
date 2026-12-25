import type { BinKind } from '../../shared/bins.ts';

/** The usual colours of the bins in the Netherlands. A town may choose others. */
const COLORS: Record<BinKind, { body: string; lid: string }> = {
  rest: { body: '#6b7280', lid: '#4b5160' }, gft: { body: '#43a047', lid: '#2e7d32' }, pmd: { body: '#f58a1f', lid: '#d46f0a' }, paper: { body: '#2f7fd6', lid: '#1f5fa8' }
};

/** A wheelie bin seen from the front, a little from the side. */
export function Bin({ kind }: { kind: BinKind }) {
  const { body, lid } = COLORS[kind];
  return (
    <svg className="kliko" aria-hidden="true" viewBox="0 0 40 48">
      <circle cx="31" cy="41.5" r="5" fill="#23262e" /><circle cx="31" cy="41.5" r="1.8" fill="#c3c8d2" />
      <path d="M6 14h28l-2.6 26.2a3 3 0 0 1-3 2.8H11.6a3 3 0 0 1-3-2.8z" fill={body} />
      <path d="M28 14h6l-2.6 26.2a3 3 0 0 1-3 2.8H26z" fill={lid} opacity="0.55" />
      <path d="M12.5 20l1 17M20 20v17" stroke="#fff" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M31 9.5h5a2 2 0 0 1 2 2V14" stroke={lid} strokeWidth="2.5" strokeLinecap="round" fill="none" />
      <path d="M4 15.5v-2.2C4 9 10 6 19 6s15 3 15.5 7.3v2.2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" fill={lid} />
      <path d="M9 11.5c2-1.6 5-2.4 9-2.5" stroke="#fff" strokeOpacity="0.4" strokeWidth="1.75" strokeLinecap="round" fill="none" />
    </svg>
  );
}
