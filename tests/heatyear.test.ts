import { describe, expect, it } from 'vitest';
import { daysOf } from '../server/sources/climate.ts';
import { cold, comparable, heatYear, monthAfter } from '../shared/heatyear.ts';
import { HOUR } from '../shared/time.ts';

const days = (t: number) => Array.from({ length: 30 }, () => t);
const used = { '2025-10': 40, '2025-11': 400, '2026-10': 90, '2026-11': 500 };
const look = (patch: Partial<Parameters<typeof heatYear>[0]> = {}) => heatYear({ month: '2026-11', used, days: days(6), daysBefore: days(6), price: 0.3, today: '2026-12-29', ...patch });

describe('the heating next to a year earlier', () => {
  it('counts months across a year', () => {
    expect([monthAfter('2027-01', -1), monthAfter('2026-12', 1), monthAfter('2026-11', -12)]).toEqual(['2026-12', '2027-01', '2025-11']);
  });
  it('takes the last finished month with enough use in both years', () => {
    expect(comparable(used, '2026-12-01')).toBe('2026-11');
    expect(comparable({ ...used, '2026-12': 600, '2025-12': 600 }, '2026-12-29')).toBe('2026-11');
    expect(comparable(used, '2026-11-30')).toBeNull();
    expect(comparable({ ...used, '2025-11': 0 }, '2026-12-29')).toBeNull();
  });
  it('counts only the cold below 16 degrees', () => { expect(cold([6, 16, 20, -4])).toBe(30); });
  it('says so when it is clearly more in the same weather', () => {
    expect(look()).toMatchObject({ kwh: 500, before: 400, share: 0.25, verdict: 'more', tell: true, extra: expect.closeTo(30) });
  });
  it('does not blame the heating for a colder month', () => {
    expect(look({ days: days(3.5) })).toMatchObject({ before: 500, verdict: 'same', tell: false });
    expect(look({ days: days(1) })).toMatchObject({ before: 600, verdict: 'less', tell: false });
  });
  it('keeps quiet about a small difference, a few euros or an old month', () => {
    expect(look({ used: { ...used, '2026-11': 460 } })).toMatchObject({ verdict: 'more', tell: false });
    expect(look({ price: 0.04 })!.tell).toBe(false);
    expect(look({ price: null })).toMatchObject({ extra: null, tell: false });
    expect(look({ today: '2027-01-02' })).toMatchObject({ verdict: 'more', tell: false });
  });
  it('compares nothing without enough cold', () => { expect(look({ daysBefore: days(15) })).toBeNull(); });
});

describe('the weather of a past month', () => {
  const from = Date.UTC(2026, 9, 31), hours = Array.from({ length: 31 * 24 }, (_, i) => (from + i * HOUR) / 1000);
  it('averages each local day', () => {
    const all = daysOf('2026-11', hours, hours.map((_, i) => (i < 23 ? 50 : 8)));
    expect(all).toHaveLength(30);
    expect(all.every((t) => t === 8)).toBe(true);
  });
  it('waits until the month is complete', () => {
    expect(() => daysOf('2026-11', hours, hours.map((_, i) => (i > 700 ? null : 8)))).toThrow('nog niet compleet');
  });
  it('knows the short day of the clock change', () => {
    const march = Array.from({ length: 32 * 24 }, (_, i) => (Date.UTC(2026, 1, 28) + i * HOUR) / 1000);
    expect(daysOf('2026-03', march, march.map(() => 5))).toHaveLength(31);
  });
});
