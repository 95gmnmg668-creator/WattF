import { describe, expect, it } from 'vitest';
import { heatOf, driftOf, steadyPower } from '../shared/heat.ts';
import { BAND, planHeating, shiftAt, TYPICAL_HOUSE as house, type HeatingInput } from '../shared/heating.ts';
import { at } from './helpers.ts';

const HOURS = 18;
const input = (price: (h: number) => number, patch: Partial<HeatingInput> = {}): HeatingInput => ({
  hours: Array.from({ length: HOURS }, (_, h) => ({ start: at(h), buy: price(h), sell: price(h) - 0.13, use: 0.4, sun: 0 })),
  outside: Array.from({ length: HOURS }, () => 4), radiation: Array.from({ length: HOURS }, () => 0), inside: 20, target: 20, ...patch
});
const peak = (h: number) => (h >= 8 && h < 12 ? 0.9 : 0.25);

describe('heating a little earlier', () => {
  it('warms up before a peak and cools down during it', () => {
    const tip = planHeating(input(peak))!;
    expect(tip.warm!.end).toBeLessThanOrEqual(at(8));
    expect(tip.rest!.start).toBeLessThanOrEqual(at(8));
    expect(tip.rest!.end).toBeGreaterThanOrEqual(at(12));
    expect(tip.usual - tip.cost).toBeCloseTo(tip.gain);
  });
  it('stays within half a degree', () => {
    for (const price of [peak, (h: number) => 0.3 + 0.25 * Math.sin(h), (h: number) => (h < 3 ? 0.02 : 1)]) {
      const tip = planHeating(input(price))!;
      let inside = 20;
      for (let h = 0; h < HOURS; h++) {
        const power = steadyPower(house, inside, 20 + shiftAt(tip, at(h)), 4, 0);
        inside += driftOf(house, inside, 4, 0) + heatOf(house, power, 4) / house.mass;
        expect(Math.abs(inside - 20)).toBeLessThanOrEqual(BAND + 0.001);
      }
    }
  });
  it('does not ask when it hardly saves', () => expect(planHeating(input(() => 0.3))).toBeNull());
  it('does not ask when the house is not at its normal temperature, or is set low', () => {
    expect(planHeating(input(peak, { inside: 18 }))).toBeNull();
    expect(planHeating(input(peak, { inside: 22 }))).toBeNull();
    expect(planHeating(input(peak, { inside: 15, target: 15 }))).toBeNull();
  });
  it('has nothing to say without prices', () => expect(planHeating(input(peak, { hours: [], outside: [], radiation: [] }))).toBeNull());
});
