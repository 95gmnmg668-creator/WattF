import { describe, expect, it } from 'vitest';
import { makePlan, runCost } from '../shared/plan.ts';
import type { Load } from '../shared/types.ts';
import { at, settings, slots } from './helpers.ts';

const flat = () => ({ use: 0.5, sun: 0 });
const loads: Load[] = [{ id: 'washer', name: 'wasmachine', kwh: 1, hours: 2 }, { id: 'dishwasher', name: 'vaatwasser', kwh: 1, hours: 2 }];
const day = (price: (h: number) => number) => slots(Array.from({ length: 48 }, (_, h) => price(h)));

describe('cost of one run', () => {
  it('is energy times price on the grid', () => {
    expect(runCost(loads[0]!, at(10), day(() => 0.3), flat)).toBeCloseTo(0.3);
  });
  it('spreads over the hours it runs in', () => {
    expect(runCost(loads[0]!, at(9.5), day((h) => (h < 10 ? 0.2 : 0.4)), flat)).toBeCloseTo(0.25 * 0.2 + 0.75 * 0.4);
  });
  it('counts own solar power at what feeding back would bring in', () => {
    const cost = runCost(loads[0]!, at(12), day(() => 0.3), () => ({ use: 0.5, sun: 0.75 }));
    // half of the 0.5 kW comes from the surplus, the rest from the grid
    expect(cost).toBeCloseTo(0.5 * 0.17 + 0.5 * 0.3);
  });
  it('is unknown when prices are missing', () => {
    expect(runCost(loads[0]!, at(47), day(() => 0.3), flat)).toBeNull();
  });
});

describe('advice', () => {
  const dear = day((h) => (h >= 16 && h < 22 ? 1.1 : 0.3));
  it('says to wait out a peak and what that saves', () => {
    const plan = makePlan(at(17), dear, flat, loads, settings());
    expect(plan.mood).toBe('wait');
    expect(plan.peak).toMatchObject({ start: at(17), end: at(22), active: true, top: 1.1 });
    expect(plan.group).toMatchObject({ names: ['wasmachine', 'vaatwasser'], laterAt: at(22) });
    expect(plan.group.now).toBeCloseTo(2.2);
    expect(plan.group.later).toBeCloseTo(0.6);
  });
  it('announces a peak that is still to come', () => {
    expect(makePlan(at(9), dear, flat, loads, settings()).peak).toMatchObject({ start: at(16), active: false });
  });
  it('does not make you wait for a few cents during the day, but does at night', () => {
    const small = day((h) => (h % 24 < 12 ? 0.3 : 0.2));
    expect(makePlan(at(9), small, flat, loads, settings()).mood).toBe('fine');
    expect(makePlan(at(5), small, flat, loads, settings()).mood).toBe('wait');
    expect(makePlan(at(9), small, flat, loads, settings({ home: false })).mood).toBe('wait');
  });
  it('never advises a moment that is too late for the dishwasher', () => {
    const cheapLater = day((h) => (h >= 32 ? 0.05 : h >= 24 ? 0.3 : 0.9));
    const [washer, dishwasher] = makePlan(at(18), cheapLater, flat, loads, settings({ dishwasherReady: 7 })).advice;
    expect(washer!.bestAt).toBe(at(32));
    expect(dishwasher!.bestAt).toBe(at(24));
  });
  it('gives no advice based on estimated prices', () => {
    const plan = makePlan(at(10), slots(Array.from({ length: 48 }, (_, h) => (h >= 24 ? 0.01 : 0.6)), undefined, 24), flat, loads, settings());
    expect(plan.mood).toBe('fine');
    expect(plan.ring.filter((r) => !r.known)).toHaveLength(10);
  });
  it('expects the cost of each hour from use, sun and price', () => {
    const { ring } = makePlan(at(10), day(() => 0.3), (ms) => ({ use: 0.5, sun: ms < at(12) ? 1.5 : 0 }), loads, settings());
    expect(ring[0]).toMatchObject({ exporting: true });
    expect(ring[0]!.cost).toBeCloseTo(-0.17);
    expect(ring[2]).toMatchObject({ exporting: false });
    expect(ring[2]!.cost).toBeCloseTo(0.15);
  });
  it('uses surplus only when feeding back brings in little', () => {
    const sunny = () => ({ use: 0.4, sun: 4 }), prices = Array.from({ length: 48 }, () => 0.2);
    expect(makePlan(at(12), slots(prices), sunny, loads, settings()).mood).toBe('use');
    // netting: feeding back is worth as much as using
    expect(makePlan(at(12), slots(prices, (b) => b), sunny, loads, settings()).mood).toBe('fine');
  });
  it('has nothing to say without prices', () => {
    expect(makePlan(at(12), [], flat, loads, settings())).toMatchObject({ advice: [], ring: [], peak: null });
  });
});
