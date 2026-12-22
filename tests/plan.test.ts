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
    const [washer, dishwasher] = makePlan(at(18), cheapLater, flat, loads, settings({ dishwasherReady: 7, dishwasherNight: true })).advice;
    expect(washer!.bestAt).toBe(at(32));
    expect(dishwasher!.bestAt).toBe(at(24));
  });
  it('never makes you wait for less than ten cents, whatever the settings say', () => {
    const nine = day((h) => (h % 24 < 12 ? 0.3 : 0.21));
    expect(makePlan(at(5), nine, flat, loads, settings({ worthNight: 0.05 }))).toMatchObject({ mood: 'fine', tips: [] });
  });
  describe('tip for a dishwasher that stands ready', () => {
    const loaded = loads.map((l) => ({ ...l, ready: l.id === 'dishwasher' })), night = day((h) => (h >= 25 && h < 28 ? 0.1 : h >= 21 ? 0.2 : 0.4));
    const tip = (list: Load[], prices = night, patch = {}, hour = 18) => makePlan(at(hour), prices, flat, list, settings(patch));
    it('gives the cheapest moment and what that saves, also when it is less than worth waiting for', () => {
      const plan = tip(loaded, day((h) => (h >= 21 ? 0.3 : 0.4)));
      expect(plan.tips[0]).toMatchObject({ name: 'vaatwasser', at: at(21), price: 0.3 });
      expect(plan.tips[0]!.now).toBeCloseTo(0.4);
      expect(plan.tips[0]!.gain).toBeCloseTo(0.1);
      expect(plan.mood).toBe('fine');
    });
    it('does not propose a start at night unless that is switched on', () => {
      expect(tip(loaded).tips[0]!.at).toBe(at(21));
      expect(tip(loaded, night, { dishwasherNight: true }).tips[0]!.at).toBe(at(25));
      expect(tip(loaded, night, {}, 23.5).tips).toEqual([]);
    });
    it('has to be done by 07:00, unless power is extremely expensive until then', () => {
      const until = (price: number) => day((h) => (h < 31 ? price : h === 36 || h === 37 ? 0.1 : 0.3));
      expect(tip(loaded, until(0.79)).tips).toEqual([]);
      expect(tip(loaded, until(0.9)).tips[0]!.at).toBe(at(36));
      // one bearable moment tonight is enough
      expect(tip(loaded, day((h) => (h === 21 || h === 22 ? 0.5 : h < 31 ? 0.9 : 0.1))).tips[0]!.at).toBe(at(21));
      // and never later than 17:00
      expect(tip(loaded, day((h) => (h < 31 ? 0.9 : h < 41 ? 0.3 : 0.05))).tips[0]!.at).toBe(at(31));
    });
    it('is mentioned once, not among the devices to wait with, except during a peak', () => {
      const cheaper = day((h) => (h >= 21 ? 0.1 : 0.35));
      expect(tip(loads, cheaper).group.names).toEqual(['wasmachine', 'vaatwasser']);
      expect(tip(loaded, cheaper).group.names).toEqual(['wasmachine']);
      expect(tip(loaded, dear).group.names).toEqual(['wasmachine', 'vaatwasser']);
    });
    it('is silent when it is not ready, hardly saves or the sun is shining now', () => {
      expect(tip(loads).tips).toEqual([]);
      expect(tip(loaded, day((h) => (h >= 21 ? 0.31 : 0.4))).tips).toEqual([]);
      expect(makePlan(at(12), slots(Array.from({ length: 48 }, (_, h) => (h > 14 ? 0.05 : 0.2))), () => ({ use: 0.4, sun: 4 }), loaded, settings()).tips).toEqual([]);
    });
  });
  it('gives no advice based on estimated prices', () => {
    const plan = makePlan(at(10), slots(Array.from({ length: 48 }, (_, h) => (h >= 24 ? 0.01 : 0.6)), undefined, 24), flat, loads, settings());
    expect(plan.mood).toBe('fine');
    expect(plan.ring.filter((r) => !r.known)).toHaveLength(10);
  });
  it('expects the cost of each hour from use, sun and price', () => {
    const { ring } = makePlan(at(10), day(() => 0.3), (ms) => ({ use: 0.5, sun: ms < at(12) ? 1.5 : 0 }), loads, settings());
    expect(ring[0]).toMatchObject({ exporting: true, use: 0.5 });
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
