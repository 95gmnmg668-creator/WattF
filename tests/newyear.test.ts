import { describe, expect, it } from 'vitest';
import { FarClock, newYear } from '../shared/newyear.ts';

const MIDNIGHT = Date.parse('2027-01-01T00:00:00+01:00');

describe('the turn of the year', () => {
  it.each([[-60_000, 60], [-59_001, 60], [-59_000, 59], [-500, 1], [0, 0], [59_999, -59]])('%i ms from midnight there are %i seconds left', (ms, left) => {
    expect(newYear(MIDNIGHT + ms)).toEqual({ left, year: 2027 });
  });
  it.each([['just before', MIDNIGHT - 60_001], ['a minute later', MIDNIGHT + 60_000], ['an ordinary midnight', MIDNIGHT - 86_400_000], ['midnight in London', MIDNIGHT + 3_600_000], ['the first of February', Date.parse('2027-02-01T00:00:00+01:00')]])('stays quiet: %s', (_, ms) => {
    expect(newYear(ms)).toBeNull();
  });
});

describe('the clock of WattF on another device', () => {
  it('is not known before the first answer', () => expect(new FarClock().at(0)).toBeNull());
  it('is not thrown off by a slow answer', () => {
    const clock = new FarClock();
    // it runs 10 seconds ahead
    clock.heard(11_010, 1000, 1020);
    clock.heard(15_100, 5000, 9000);
    expect(clock.at(10_000)).toBeCloseTo(20_000, -2);
    expect(Math.abs(clock.at(10_000)! - 20_000)).toBeLessThanOrEqual(10);
  });
  it('follows when one of the clocks is changed', () => {
    const clock = new FarClock();
    clock.heard(11_010, 1000, 1020);
    clock.heard(5010, 5000, 5020);
    expect(clock.at(6000)).toBe(6000);
  });
});
