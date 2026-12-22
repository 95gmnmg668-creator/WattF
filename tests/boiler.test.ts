import { describe, expect, it } from 'vitest';
import { boilerLoad, DRAW } from '../shared/boiler.ts';
import { makePlan } from '../shared/plan.ts';
import type { Load } from '../shared/types.ts';
import { at, settings, slots } from './helpers.ts';

const mild = () => 8, flat = () => ({ use: 0.5, sun: 0 });
const day = (price: (h: number) => number) => slots(Array.from({ length: 48 }, (_, h) => price(h)));
const load = (temperature: number, hour: number, outside: (ms: number) => number = mild): Load => ({ id: 'boiler', name: 'boiler', ready: true, ...boilerLoad({ temperature, target: 50 }, at(hour), outside)! });
const tips = (l: Load, hour: number, price: (h: number) => number, flow = flat) => makePlan(at(hour), day(price), flow, [l], settings()).tips;

/** Degrees left at `hour` when nothing is heated, worked out apart from the code: 200 litres, 6 kWh a day and a slow loss. */
function left(from: number, temperature: number, hour: number): number {
  let t = temperature;
  for (let h = Math.floor(from); h < hour; h++) t -= (6 * DRAW[h % 24]!) / (200 * 0.001163) + (t - 18) / 110;
  return t;
}

describe('hot water', () => {
  it('spreads the use over a whole day', () => expect(DRAW.reduce((a, b) => a + b, 0)).toBeCloseTo(1));
  it('leaves water alone that is still hot', () => {
    expect(boilerLoad({ temperature: 46, target: 50 }, at(12), mild)).toBeNull();
    expect(boilerLoad({ temperature: 52, target: 50 }, at(12), mild)).toBeNull();
  });
  it('never waits until less than 60% is left, however cheap it gets', () => {
    for (let hour = 0; hour < 24; hour++) for (const temperature of [30, 34, 36, 38, 40, 42, 44]) {
      const l = load(temperature, hour), latest = Math.round((l.latest! - at(0)) / 3_600_000);
      if (l.latest! > at(hour)) expect(left(hour, temperature, latest)).toBeGreaterThanOrEqual(34);
      const tip = tips(l, hour, (h) => 1 - h * 0.02)[0];
      if (tip) { expect(tip.at).toBeLessThanOrEqual(l.latest!); expect(left(hour, temperature, Math.round((tip.at - at(0)) / 3_600_000))).toBeGreaterThanOrEqual(34); }
      if (temperature <= 34) expect(tip).toBeUndefined();
    }
  });
  it('gives the cheapest moment within that time and what it saves', () => {
    const tip = tips(load(42, 9), 9, (h) => (h === 13 ? 0.1 : h === 40 ? 0 : 0.4))[0]!;
    expect(tip).toMatchObject({ id: 'boiler', at: at(13), price: 0.1 });
    expect(tip.gain).toBeCloseTo(load(42, 9).kwh * 0.3);
  });
  it('counts that warm air makes heating cheaper', () => {
    const l = load(42, 9, (ms) => (ms >= at(13) ? 15 : 0));
    expect(tips(l, 9, () => 0.4)[0]!.at).toBe(at(13));
    expect(tips(load(42, 9), 9, () => 0.4)).toEqual([]);
  });
  it('is silent when own sun is left over now', () => {
    expect(tips(load(42, 12), 12, (h) => (h > 13 ? 0.01 : 0.2), () => ({ use: 0.4, sun: 4 }))).toEqual([]);
  });
  it('comes after the dishwasher', () => {
    const dishwasher: Load = { id: 'dishwasher', name: 'vaatwasser', kwh: 1, hours: 2, ready: true };
    expect(makePlan(at(9), day((h) => (h >= 12 ? 0.1 : 0.35)), flat, [load(42, 9), dishwasher], settings()).tips.map((t) => t.id)).toEqual(['dishwasher', 'boiler']);
  });
});
