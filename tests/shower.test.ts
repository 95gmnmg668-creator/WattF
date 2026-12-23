import { describe, expect, it } from 'vitest';
import { heatPumpCop } from '../shared/heat.ts';
import { SHOWER, showerTip } from '../shared/shower.ts';
import { at, slots } from './helpers.ts';

const flat = () => ({ use: 0.5, sun: 0 }), hot = { temperature: 48, target: 50 };
const day = (price: (h: number) => number, known = 48) => slots(Array.from({ length: 48 }, (_, h) => price(h)), undefined, known);
const tip = (hour: number, price: (h: number) => number, { water = hot, outside = 5, known = 48 } = {}) => showerTip(water, at(hour), day(price, known), flat, () => outside);
const evening = (h: number) => (h >= 17 && h < 20 ? 0.5 : 0.25);

describe('a good moment to shower', () => {
  it('compares warming the water up now with the dearest hour ahead', () => {
    const found = tip(13, evening)!, kwh = SHOWER / heatPumpCop(5, 50);
    expect(found.at).toBe(at(17));
    expect(found.now).toBeCloseTo(kwh * 0.25);
    expect(found.later).toBeCloseTo(kwh * 0.5);
  });
  it('is silent when a later hour is clearly cheaper, or in the dear hours themselves', () => {
    expect(tip(13, (h) => (h === 15 ? 0.1 : evening(h)))).toBeNull();
    expect(tip(18, evening)).toBeNull();
  });
  it('is silent when it saves less than ten cents', () => expect(tip(13, (h) => (h === 18 ? 0.38 : 0.25))).toBeNull());
  it('counts more in the cold, when warming up takes more power', () => {
    const price = (h: number) => (h === 18 ? 0.41 : 0.25);
    expect(tip(13, price, { outside: -7 })).not.toBeNull();
    expect(tip(13, price, { outside: 15 })).toBeNull();
  });
  it('never says so during a peak, however much worse it gets', () => expect(tip(13, (h) => (h === 18 ? 1.2 : 0.6))).toBeNull());
  it('is silent at night and does not count dear hours in which people sleep', () => {
    expect(tip(3, evening)).toBeNull();
    expect(tip(20, (h) => (h >= 23 && h < 31 ? 0.6 : 0.25))).toBeNull();
  });
  it('is silent when showering would leave less than 60% hot water', () => {
    expect(tip(13, evening, { water: { temperature: 41, target: 50 } })).toBeNull();
    expect(tip(13, evening, { water: { temperature: 41, target: 50, litres: 300 } as typeof hot })).not.toBeNull();
  });
  it('does not guess with prices that are not known yet', () => expect(tip(13, evening, { known: 16 })).toBeNull());
});
