import type { Mood } from '../../shared/dishes.ts';

const FACES: Record<Mood, { color: string; brows?: string; mouth: string; teeth?: string }> = {
  blij: { color: '#7ed08a', mouth: 'M14 28q10 11 20 0' },
  neutraal: { color: '#f4cf4d', mouth: 'M16 32h16' },
  boos: { color: '#f59a3c', brows: 'M11 14l9 4M37 14l-9 4', mouth: 'M15 35q9-8 18 0' },
  woest: { color: '#e5483d', brows: 'M9 12l12 7M39 12l-12 7', mouth: 'M13 29h22v9H13z', teeth: 'M13 33.5h22M18.5 29v9M24 29v9M29.5 29v9' }
};

/** How the dishwasher feels about waiting. */
export function Face({ mood }: { mood: Mood }) {
  const { color, brows, mouth, teeth } = FACES[mood];
  return (
    <svg className="face" role="img" aria-label={`Kijkt ${mood}`} viewBox="0 0 48 48">
      <circle className="skin" cx="24" cy="24" r="23" style={{ fill: color }} />
      <circle className="eye" cx="17" cy="21" r="2.5" /><circle className="eye" cx="31" cy="21" r="2.5" />
      {brows && <path d={brows} />}
      <path d={mouth} className={teeth && 'jaw'} />{teeth && <path d={teeth} className="teeth" />}
    </svg>
  );
}
