import type { Mood } from '../../shared/dishes.ts';

const FACES: Record<Mood | 'trots', { color: string; brows?: string; mouth: string; teeth?: string }> = {
  trots: { color: '#7ed08a', mouth: 'M13 27h22q-2 11-11 11t-11-11z' },
  blij: { color: '#7ed08a', mouth: 'M14 28q10 11 20 0' },
  neutraal: { color: '#f4cf4d', mouth: 'M16 32h16' },
  boos: { color: '#f59a3c', brows: 'M11 14l9 4M37 14l-9 4', mouth: 'M15 35q9-8 18 0' },
  woest: { color: '#e5483d', brows: 'M9 12l12 7M39 12l-12 7', mouth: 'M13 29h22v9H13z', teeth: 'M13 33.5h22M18.5 29v9M24 29v9M29.5 29v9' }
};

/** How the dishwasher feels about waiting, or `trots` when someone just emptied it. Moves a little, unless someone's device asks for calm. */
export function Face({ mood }: { mood: Mood | 'trots' }) {
  const { color, brows, mouth, teeth } = FACES[mood];
  return (
    <svg className="face" data-mood={mood} role="img" aria-label={`Kijkt ${mood}`} viewBox="0 0 48 48">
      <g className="head">
        <circle className="skin" cx="24" cy="24" r="23" style={{ fill: color }} />
        <g className="eyes"><circle cx="17" cy="21" r="2.5" /><circle cx="31" cy="21" r="2.5" /></g>
        {brows && <path className="brows" d={brows} />}
        <g className="mouth"><path d={mouth} className={teeth || mood === 'trots' ? 'jaw' : undefined} />{teeth && <path d={teeth} className="teeth" />}</g>
      </g>
      {mood === 'woest' && <g className="steam"><path d="M15 0q-3-3 0-6" /><path d="M24 -2q-3-3 0-6" /><path d="M33 0q-3-3 0-6" /></g>}
    </svg>
  );
}
