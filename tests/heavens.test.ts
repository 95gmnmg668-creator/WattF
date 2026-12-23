import { describe, expect, it } from 'vitest';
import { heavensAt } from '../shared/heavens.ts';

const at = (iso: string) => heavensAt(Date.parse(iso));

describe('the sky at night', () => {
  it('says nothing by day', () => expect(at('2026-12-24T12:00Z')).toBeNull());
  it('knows the full moon of 24 December 2026 as the largest since 2018', () => {
    const sky = at('2026-12-23T22:30Z')!;
    expect(sky.title).toBe('De grootste volle maan sinds 2018.');
    expect(sky.lights.map((l) => l.name)).toEqual(['Maan', 'Jupiter', 'Mars', 'Saturnus']);
    expect(sky.lights[0]!.distance).toBeGreaterThan(356_000);
    expect(sky.lights[0]!.distance).toBeLessThan(358_000);
  });
  it('notices a planet next to the moon', () => expect(at('2026-12-27T22:00Z')!.line).toBe('Jupiter vlak bij de maan'));
  it('puts shooting stars before a planet', () => expect(at('2027-01-04T00:00Z')).toMatchObject({ line: 'Vallende sterren vannacht', about: null }));
  it('shows a path that ends where the planet sets', () => {
    const path = at('2027-01-08T21:30Z')!.lights[0]!.path;
    expect(path[0]!.azimuth).toBeLessThan(90);
    expect(path.at(-1)!.azimuth).toBeGreaterThan(270);
    expect(path.slice(1, -1).every((p) => p.altitude > -4)).toBe(true);
  });
  it('finds the partial eclipse of 28 August 2026', () => expect(at('2026-08-28T03:00Z')!.line).toBe('Maansverduistering'));
});
