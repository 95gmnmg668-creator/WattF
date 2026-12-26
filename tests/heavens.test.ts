import { describe, expect, it } from 'vitest';
import { heavensAt, skyAbove, moonsOfJupiter } from '../shared/heavens.ts';

const at = (iso: string) => heavensAt(Date.parse(iso));

describe('the sky at night', () => {
  it('says nothing on an ordinary day', () => expect(at('2026-12-24T12:00Z')).toBeNull());
  it('knows the shortest day', () => expect(at('2026-12-21T12:00Z')).toMatchObject({ name: 'Zonnewende', about: ['Zon'] }));
  it('shows the moon in front of the sun on 2 August 2027', () => {
    const sky = at('2027-08-02T09:05Z')!;
    expect(sky.text).toContain('39% bedekt');
    expect(Math.hypot(sky.bite!.x, sky.bite!.y)).toBeLessThan(1.2);
  });
  it('keeps the moons of Jupiter within their orbits', () => {
    const moons = moonsOfJupiter(Date.parse('2026-12-23T22:30Z'));
    expect(moons.every((m) => Math.hypot(m.x, m.y) < 27)).toBe(true);
    expect(moons.length).toBeGreaterThan(1);
  });
  it('knows the full moon of 24 December 2026 as the largest since 2018', () => {
    const sky = at('2026-12-23T22:30Z')!;
    expect(sky.title).toBe('De grootste volle maan sinds 2018.');
    expect(sky.lights.map((l) => l.name)).toEqual(['Maan', 'Jupiter', 'Mars', 'Saturnus']);
    expect(sky.lights[0]!.distance).toBeGreaterThan(356_000);
    expect(sky.lights[0]!.distance).toBeLessThan(358_000);
  });
  it('notices a planet next to the moon', () => expect(at('2026-12-27T22:00Z')!.name).toBe('Jupiter vlak bij de maan'));
  it('puts shooting stars before a planet', () => expect(at('2027-01-04T00:00Z')).toMatchObject({ name: 'Vallende sterren vannacht', about: [] }));
  it('shows a path that ends where the planet sets', () => {
    const path = at('2027-01-08T21:30Z')!.lights[0]!.path;
    expect(path[0]!.azimuth).toBeLessThan(90);
    expect(path.at(-1)!.azimuth).toBeGreaterThan(270);
    expect(path.slice(1, -1).every((p) => p.altitude > -4)).toBe(true);
  });
  it('finds the partial eclipse of 28 August 2026', () => expect(at('2026-08-28T03:00Z')!.name).toBe('Maansverduistering'));
});

describe('the sky for whoever asks', () => {
  it('always shows something that can be drawn, by day and by night', () => {
    for (let ms = Date.parse('2027-01-01T00:00Z'); ms < Date.parse('2027-12-31T00:00Z'); ms += 53 * 3_600_000 + 17 * 60_000) {
      const sky = skyAbove(ms);
      expect(sky.title).toMatch(/\.$/);
      for (const name of sky.about) expect(sky.lights.map((l) => l.name)).toContain(name);
    }
  });
  it('shows the sun on an ordinary day, when there is no picture on the first screen', () => {
    const noon = Date.parse('2026-12-25T12:08Z');
    expect(heavensAt(noon)).toBeNull();
    expect(skyAbove(noon)).toMatchObject({ about: ['Zon'], title: 'De zon staat laag in het zuiden.' });
  });
  it('keeps what is special', () => {
    const night = Date.parse('2027-01-08T21:30Z');
    expect(skyAbove(night)).toEqual(heavensAt(night));
  });
  it('knows a bright planet from something special', () => {
    expect(at('2027-01-08T21:30Z')!.ordinary).toBe(true);
    for (const moment of ['2026-12-21T12:00Z', '2026-12-27T22:00Z', '2027-01-04T00:00Z', '2026-08-28T03:00Z']) expect(at(moment)!.ordinary).toBeUndefined();
  });
});
