import { describe, expect, it } from 'vitest';
import { almanac, biteAt, examples, RARITIES, shadowOn } from '../shared/almanac.ts';
import { heavensAt } from '../shared/heavens.ts';
import { peakOf, SHOWERS } from '../shared/showers.ts';
import { localDate } from '../shared/time.ts';
import { whyOf } from '../web/src/stories.ts';

const start = Date.parse('2026-12-29T11:00Z'), year = almanac(start, Date.parse('2027-12-31T11:00Z')), on = (day: string) => year.filter((h) => localDate(h.at) === day);

describe('what is coming in the sky', () => {
  it('is in order, once each, and every one of them can be explained', () => {
    expect(year.length).toBeGreaterThan(30);
    expect(year.map((h) => h.at)).toEqual(year.map((h) => h.at).sort((a, b) => a - b));
    expect(new Set(year.map((h) => h.id)).size).toBe(year.length);
    for (const h of year) { const why = whyOf(h); expect(why.text).toMatch(/\.$/); expect(why.text + why.note + h.text + h.when).not.toMatch(/undefined|NaN|null/); }
  });
  it('has the peaks of the shooting stars on the days of the IMO calendar for 2027', () => {
    const days: Record<string, string> = { quadrantiden: '2027-01-04', lyriden: '2027-04-23', 'eta-aquariiden': '2027-05-06', perseiden: '2027-08-13', orioniden: '2027-10-22', leoniden: '2027-11-18', geminiden: '2027-12-14', ursiden: '2027-12-23' };
    for (const s of SHOWERS) expect(localDate(peakOf(s, Date.parse(`${days[s.id]!}T12:00Z`)))).toBe(days[s.id]);
  });
  it('tells to look for the Quadrantids just before the morning', () => expect(on('2027-01-04').find((h) => h.kind === 'shower')).toMatchObject({ when: '04:00 tot 07:00', big: true }));
  it('knows the eclipses that can be seen from here, and leaves out the others', () => {
    expect(year.filter((h) => h.kind === 'solar').map((h) => [localDate(h.at), Math.round(h.covered! * 100)])).toEqual([['2027-08-02', 39]]);
    expect(year.filter((h) => h.kind === 'lunar').map((h) => localDate(h.at))).toEqual(['2027-02-21']);
  });
  it('has the oppositions of 2027 on the right nights', () => expect(year.filter((h) => h.kind === 'opposition').map((h) => [h.about[0], localDate(h.peak)])).toEqual([['Jupiter', '2027-02-11'], ['Mars', '2027-02-19'], ['Saturnus', '2027-10-18']]));
  it('sees the moon next to two planets as one thing', () => expect(on('2027-04-15')[0]).toMatchObject({ name: 'Maan bij Jupiter en Mars', about: ['Maan', 'Jupiter', 'Mars'] }));
  it('has an example of every kind, also when that takes years', () => {
    const all = examples(start, year);
    expect(new Set(all.map((h) => h.kind))).toEqual(new Set(['shower', 'solar', 'lunar', 'full', 'meeting', 'opposition', 'elongation', 'season', 'apsis']));
    expect(localDate(all.find((h) => h.kind === 'lunar')!.peak)).toBe('2028-12-31');
  });
  it('puts the moon in the shadow and in front of the sun at the right moment', () => {
    const { x, y, inner, size } = shadowOn(Date.parse('2028-12-31T16:52Z')), sun = biteAt(Date.parse('2027-08-02T09:05Z'));
    expect(Math.hypot(x, y) + size).toBeLessThan(inner);
    expect(Math.hypot(sun.x, sun.y)).toBeLessThan(1.15);
    expect(Math.hypot(...Object.values(biteAt(Date.parse('2027-08-02T06:00Z'))).slice(0, 2))).toBeGreaterThan(2.1);
  });
  it('gives the same hours on the first screen', () => expect(heavensAt(Date.parse('2027-01-04T00:00Z'))!.text).toContain('Kijk tussen 04:00 en 07:00'));
  it('links every rarity to an explanation', () => { for (const r of RARITIES) { expect(r.link).toMatch(/^https:\/\//); expect(r.text).toMatch(/\.$/); } });
});
