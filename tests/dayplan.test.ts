import { describe, expect, it } from 'vitest';
import { planDay, type DayInput } from '../shared/dayplan.ts';
import { fullTank, heatPumpCop, steadyPower, type House, type Tank } from '../shared/heat.ts';
import { schedule, type Job } from '../shared/schedule.ts';
import { extraCost, planStore, type Hour, type Store } from '../shared/store.ts';
import { HOUR } from '../shared/time.ts';

const T0 = Date.UTC(2027, 0, 11, 23);
const make = (price: (h: number) => number, extra: { sun?: (h: number) => number; use?: number; sell?: (h: number) => number; n?: number } = {}): Hour[] =>
  Array.from({ length: extra.n ?? 24 }, (_, h) => ({ start: T0 + h * HOUR, buy: price(h), sell: (extra.sell ?? ((x) => price(x) - 0.13))(h), use: extra.use ?? 0.3, sun: extra.sun?.(h) ?? 0 }));
const at = (h: number) => T0 + h * HOUR;
const job = (id: string, more: Partial<Job> = {}): Job => ({ id, kwh: 1, hours: 2, from: 0, to: 24, ...more });
const tank: Tank = { litres: 200, target: 50, reserve: 0.4, power: 1.8, tau: 110 };
const house: House = { loss: 0.16, mass: 10, gains: 0.35, windows: 3, water: 35, power: 2.4 };
const draw = Array.from({ length: 24 }, (_, h) => (h === 7 ? 2.5 : h === 21 ? 2.5 : 0.05));
const cold = Array.from({ length: 24 }, () => 0), dark = cold;

describe('a store', () => {
  const store: Store = { level: 5, floor: () => 2, ceiling: () => 8, powers: [1], next: (l, p) => l + 3 * p - 1, endValue: 0 };
  it('fills up in the cheap hours and stays within its limits', () => {
    const plan = planStore(store, make((h) => (h % 6 === 2 ? 0.1 : 0.4)));
    expect(plan.levels.every((l) => l >= 2 - 1e-6 && l <= 8 + 1e-6)).toBe(true);
    expect(plan.powers[2]).toBe(1);
    const dear = plan.powers.reduce((n, p, h) => n + (h % 6 === 2 ? 0 : p), 0);
    expect(dear).toBeLessThan(plan.powers.reduce((n, p) => n + p, 0));
  });
  it('is never dearer than any fixed pattern that also stays within the limits', () => {
    const hours = make((h) => 0.2 + 0.15 * Math.sin(h));
    const cost = (powers: number[]) => powers.reduce((n, p, h) => n + extraCost(hours[h]!, p), 0);
    const plan = planStore(store, hours);
    for (const shift of [0, 1, 2]) {
      let level = 5, ok = true;
      const powers = hours.map((_, h) => (h % 3 === shift ? 1 : 0));
      for (const p of powers) { level = store.next(level, p, 0); if (level < 2 || level > 8) ok = false; }
      if (ok) expect(plan.cost).toBeLessThanOrEqual(cost(powers) + 0.02);
    }
  });
  it('gets out of the cold first, whatever the price', () => {
    expect(planStore({ ...store, level: 1 }, make((h) => (h === 0 ? 5 : 0.1))).powers[0]).toBe(1);
  });
});

describe('appliances together', () => {
  it('do not both take the same small surplus', () => {
    // two sunny blocks with 0.5 kW left over, dear at other times
    const hours = make(() => 0.3, { use: 0.3, sun: (h) => ([10, 11, 14, 15].includes(h) ? 0.8 : 0), sell: () => 0.02 });
    expect(schedule([job('washer'), job('dishwasher')], hours).map((p) => p.start).sort((a, b) => a - b)).toEqual([10, 14]);
  });
  it('stay under the main fuse', () => {
    const hours = make((h) => (h === 3 || h === 4 ? 0.1 : 0.3)), jobs = [job('a', { kwh: 4 }), job('b', { kwh: 4 })];
    const free = schedule(jobs, hours).map((p) => p.start), tight = schedule(jobs, hours, 3).map((p) => p.start);
    expect(free).toEqual([3, 3]);
    expect(Math.abs(tight[0]! - tight[1]!)).toBeGreaterThanOrEqual(2);
  });
  it('dries after washing, only in allowed hours', () => {
    const awake = (h: number) => h >= 7 && h < 23;
    const placed = schedule([job('dryer', { kwh: 1.6, after: 'washer', allowed: awake }), job('washer')], make((h) => (h < 6 ? 0.1 : 0.3)));
    const start = Object.fromEntries(placed.map((p) => [p.id, p.start]));
    expect(start.dryer).toBeGreaterThanOrEqual(start.washer! + 2);
    expect(awake(start.dryer!) && awake(start.dryer! + 1)).toBe(true);
  });
  it('never overlap when they exclude each other', () => {
    const placed = schedule([job('a', { notWith: ['b'] }), job('b')], make((h) => (h === 5 || h === 6 ? 0.05 : 0.4)));
    expect(Math.abs(placed[0]!.start - placed[1]!.start)).toBeGreaterThanOrEqual(2);
  });
  it('never hold back what may always run, the others make room', () => {
    const hours = make(() => 0.3, { n: 4 }), never = () => false;
    const dishwasher = job('dishwasher', { always: true, allowed: never, notWith: ['washer'], to: 4 });
    expect(schedule([job('washer', { to: 2 }), dishwasher], hours, 0.1)).toEqual([expect.objectContaining({ id: 'dishwasher', start: 0 })]);
    expect(schedule([job('washer', { to: 4 }), dishwasher], hours).map((p) => [p.id, p.start])).toEqual([['dishwasher', 0], ['washer', 2]]);
    // the known prices end before the run does
    expect(schedule([job('dishwasher', { always: true, hours: 5 })], hours)).toHaveLength(1);
  });
  it('leaves out what does not fit', () => {
    expect(schedule([job('a', { from: 23 })], make(() => 0.3))).toEqual([]);
  });
});

describe('a day', () => {
  const base = (hours: Hour[]): DayInput => ({ hours, outside: cold, radiation: dark, tank: { spec: tank, level: fullTank(tank) * 0.6, draw }, house: { spec: house, inside: 20, comfort: 20, band: 0.5 } });
  const peak = (h: number) => (h >= 16 && h < 21 ? 1.1 : 0.3);
  it('keeps hot water and heating out of a peak and gives an amount', () => {
    const plan = planDay({ ...base(make(peak)), operable: ['boiler'] });
    expect(plan.load.boiler!.slice(16, 21).every((p) => p === 0)).toBe(true);
    const at16 = plan.load.heating!.slice(16, 21).reduce((a, b) => a + b, 0), steady = 5 * steadyPower(house, 20, 20, 0, 0);
    expect(at16).toBeLessThan(steady / 2);
    expect(plan.saving).toBeGreaterThan(0.5);
    expect(plan.steps.find((s) => s.device === 'boiler')!.by).toBe('wattf');
    expect(plan.steps.find((s) => s.device === 'heating')!.by).toBe('person');
  });
  it('never runs the heat pump for water and house at full power together', () => {
    const plan = planDay(base(make((h) => (h === 3 ? 0.05 : 0.35))));
    plan.load.boiler!.forEach((p, i) => expect(p / tank.power + plan.load.heating![i]! / house.power).toBeLessThanOrEqual(1 + 1e-6));
  });
  it('does not let settings switch off the lower limits', () => {
    const input = base(make(peak));
    const plan = planDay({ ...input, house: { ...input.house!, comfort: 10, band: 5, inside: 15 }, tank: { ...input.tank!, spec: { ...tank, reserve: 0 } } });
    let inside = 15;
    plan.load.heating!.forEach((p) => { inside += (house.gains - house.loss * inside + (p - 0.25 * Math.max(0, p - 1.2)) * heatPumpCop(0, 35)) / house.mass; });
    expect(inside).toBeGreaterThan(14.8);
  });
  it('starts right away when waiting gains too little', () => {
    const hours = make((h) => (h < 5 ? 0.3 : 0.28)), input = { hours, outside: cold, radiation: dark, jobs: [job('dishwasher')] };
    expect(planDay({ ...input, worth: 0.05 }).steps[0]).toMatchObject({ start: at(0), saving: 0 });
    expect(planDay(input).steps[0]!.start).toBeGreaterThan(at(0));
  });
  it('picks the cheapest moment for the dishwasher, which a person may always overrule', () => {
    const plan = planDay({ hours: make((h) => (h === 13 || h === 14 ? 0.1 : 0.4)), outside: cold, radiation: dark, operable: ['dishwasher'], jobs: [job('dishwasher', { always: true })] });
    expect(plan.steps).toEqual([expect.objectContaining({ start: at(13), by: 'wattf', optional: true })]);
    expect(plan.steps[0]!.saving).toBeCloseTo(0.3);
  });
  it('leaves the dishwasher to a person when no moment meets the rules', () => {
    const plan = planDay({ hours: make(() => 0.3), outside: cold, radiation: dark, operable: ['dishwasher'], jobs: [job('dishwasher', { always: true, allowed: () => false })] });
    expect(plan.steps).toEqual([expect.objectContaining({ start: at(0), by: 'person', optional: true })]);
  });
  it('limits the panels only when feeding back costs money and there is something left', () => {
    const hours = make((h) => (h >= 12 && h < 15 ? 0.05 : 0.3), { sun: (h) => (h >= 10 && h < 16 ? 3 : 0), sell: (h) => (h >= 12 && h < 15 ? -0.08 : 0.17) });
    const plan = planDay({ hours, outside: cold, radiation: dark, inverter: true });
    expect(plan.steps).toEqual([{ device: 'solar', action: 'limit', start: at(12), end: at(15), saving: expect.closeTo(3 * 2.7 * 0.08, 5), by: 'person' }]);
    expect(planDay({ hours, outside: cold, radiation: dark }).steps).toEqual([]);
  });
  it('switches the panels off and uses power when that brings in money', () => {
    const hours = make((h) => (h === 13 || h === 14 ? -0.3 : 0.25), { sun: (h) => (h >= 10 && h < 16 ? 3 : 0), sell: (h) => (h === 13 || h === 14 ? -0.42 : 0.12) });
    const plan = planDay({ hours, outside: cold, radiation: dark, inverter: true, jobs: [job('dishwasher', { from: 8 })] });
    expect(plan.steps).toContainEqual(expect.objectContaining({ device: 'dishwasher', start: at(13) }));
    expect(plan.steps).toContainEqual(expect.objectContaining({ device: 'solar', action: 'off', start: at(13), end: at(15) }));
  });
  it('counts washing and drying as one decision', () => {
    const plan = planDay({ hours: make((h) => (h >= 12 && h < 16 ? 0.05 : 0.3)), outside: cold, radiation: dark, jobs: [job('washer', { from: 8 }), job('dryer', { from: 10, after: 'washer' })] });
    expect(plan.steps.map((s) => [s.device, s.start])).toEqual([['washer', at(12)], ['dryer', at(14)]]);
    expect(plan.steps[0]!.saving).toBeCloseTo(0.5);
    expect(plan.steps[1]!.saving).toBe(0);
  });
  it('has nothing to do without prices', () => expect(planDay({ hours: [], outside: [], radiation: [] })).toEqual({ steps: [], load: {}, saving: 0 }));
});
