import type { BinKind } from '../../shared/bins.ts';

interface Paint { top: string; lip: string; rim: string; rimSide: string; front: string; foot: string; side: string }
const DARK = { rim: '#4a505c', rimSide: '#31353f', front: '#3b404b', foot: '#31353f', side: '#252830' };
/** The usual colours in the Netherlands: a dark bin with a coloured lid. A town may choose others. */
const PAINT: Record<BinKind, Paint> = {
  rest: { ...DARK, top: '#6a7180', lip: '#565c69' }, gft: { ...DARK, top: '#7cb98c', lip: '#569a69' }, pmd: { ...DARK, top: '#ff7a3d', lip: '#ea5a1c' },
  paper: { top: '#6aa5f2', lip: '#4a8ae0', rim: '#3a78cf', rimSide: '#2a5ca6', front: '#3f7fd6', foot: '#336cbb', side: '#2a5ca6' }
};

/** A wheelie bin seen a little from above and from the left. */
export function Bin({ kind }: { kind: BinKind }) {
  const c = PAINT[kind];
  return (
    <svg className="kliko" aria-hidden="true" viewBox="0 0 40 52">
      <ellipse cx="21" cy="49" rx="17" ry="2" fill="#16181d" opacity="0.14" />
      <ellipse cx="33.2" cy="44.6" rx="3" ry="4.6" fill="#14161b" /><ellipse cx="33.8" cy="44.6" rx="1.2" ry="2" fill="#8a909c" />
      <path d="M11 6.2V4.6a1 1 0 0 1 1-1h20a1 1 0 0 1 1 1v1.6" fill="none" stroke={c.rimSide} strokeWidth="1.8" />
      <path d="M27.5 17l8-2-2.8 29.4a2 2 0 0 1-1.2 1.6L25.6 49z" fill={c.side} />
      <path d="M4.8 17h23l-1.7 30.2A2 2 0 0 1 24.1 49H9.4a2 2 0 0 1-2-1.8z" fill={c.front} />
      <path d="M7.1 43h19.2l-.2 4.2a2 2 0 0 1-2 1.8H9.4a2 2 0 0 1-2-1.8z" fill={c.foot} />
      <path d="M8 20l1.4 21" stroke="#fff" strokeOpacity="0.14" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M11 20.6h10.6" stroke="#000" strokeOpacity="0.28" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M29 14.6l8.2-2.4v3.2L29 18z" fill={c.rimSide} />
      <path d="M3 14.6h26V18H4a1 1 0 0 1-1-1z" fill={c.rim} />
      <path d="M29 12.2l8.2-2.7v2.9L29 15z" fill={c.lip} /><path d="M29 12.2l8.2-2.7v2.9L29 15z" fill="#000" opacity="0.18" />
      <path d="M3 12.2h26V15H3.6a.6.6 0 0 1-.6-.6z" fill={c.lip} />
      <path d="M3 12.2l6.6-6a2 2 0 0 1 1.3-.5h21.6a2 2 0 0 1 1.4.6l3.3 3.2-8.2 2.7z" fill={c.top} />
      <path d="M9.4 10.4l3.4-2.9h17.4l1.6 1.6-4.4 1.3z" fill="#fff" opacity="0.2" />
    </svg>
  );
}
