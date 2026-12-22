import { heatPumpCop, houseStore, steadyPower, type House } from './heat.ts';
import { extraCost, runStore, type Hour } from './store.ts';
import { HOUR } from './time.ts';
import type { HeatingTip } from './types.ts';

/** An average, well insulated house with floor heating. Not measured, so savings are estimates. */
export const TYPICAL_HOUSE: House = { loss: 0.16, mass: 10, gains: 0.35, windows: 3, water: 35, power: 2.4 };
/** This many degrees warmer or cooler at most, as the resident agreed. */
export const BAND = 0.5;
/** Whatever is set, never propose a temperature below this. */
const COLDEST = 15;
/** Below this many euros it is not worth a question. */
const LEAST = 0.1;
const LONGEST = { warm: 6, rest: 10 };

interface Block { from: number; to: number }
type Window = Block | null;

export interface HeatingInput {
  /** Whole hours with a known price, `use` without the heating. */
  hours: Hour[];
  outside: number[];
  radiation: number[];
  inside: number;
  /** What the thermostat is set to. */
  target: number;
  house?: House;
}

/**
 * Looks for one period in which the house gets a little warmer and one after it in which it may cool down a little.
 * null when that saves too little, or when the house is not near its normal temperature.
 */
export function planHeating({ hours, outside, radiation, inside, target, house = TYPICAL_HOUSE }: HeatingInput): Omit<HeatingTip, 'answer' | 'asks'> | null {
  const n = hours.length;
  if (n < 3 || target - BAND < COLDEST || Math.abs(inside - target) > BAND + 0.05) return null;
  const buy = hours.map((h) => h.buy).sort((a, b) => a - b), usual = Math.max(0.01, buy[Math.floor(n * 0.3)]!);
  // warmth that is left in the house at the end has to count, otherwise cooling down would always look cheap
  const worth = (usual / heatPumpCop(outside[0]!, house.water)) * house.mass;
  const store = houseStore(house, inside, { floor: () => target - BAND, ceiling: () => target + BAND }, { outside, radiation }, hours.map(() => 1), worth);
  const run = (warm: Window, rest: Window) => {
    const wanted = (i: number) => target + (warm && i >= warm.from && i < warm.to ? BAND : rest && i >= rest.from && i < rest.to ? -BAND : 0);
    const { powers, levels } = runStore(store, (level, i) => steadyPower(house, level, wanted(i), outside[i]!, radiation[i]!), n);
    const paid = powers.reduce((sum, p, i) => sum + extraCost(hours[i]!, p), 0);
    return { paid, total: paid - levels[n]! * worth, power: powers.reduce((a, b) => a + b, 0) };
  };
  const plain = run(null, null);
  const windows = (from: number, to: number, longest: number) => {
    const list: Block[] = [];
    for (let a = from; a < to; a++) for (let b = a + 1; b <= Math.min(to, a + longest); b++) list.push({ from: a, to: b });
    return list;
  };
  const best = (options: Window[], cost: (w: Window) => number) => options.reduce((a, w) => { const c = cost(w); return c < a.cost - 0.001 ? { w, cost: c } : a; }, { w: null as Window, cost: cost(null) }).w;
  const warmFor = (rest: Window) => best(windows(0, rest?.from ?? n, LONGEST.warm), (w) => run(w, rest).total);
  const restFor = (warm: Window) => best(windows(warm?.to ?? 0, n, LONGEST.rest), (r) => run(warm, r).total);

  // choosing one after the other, from both sides, comes close to trying every pair and is much quicker
  const first = restFor(null), a = { warm: warmFor(first), rest: first }, second = warmFor(null), b = { warm: second, rest: restFor(second) };
  const found = run(a.warm, a.rest).total <= run(b.warm, b.rest).total ? a : b, gain = plain.total - run(found.warm, found.rest).total;
  if (gain < LEAST || !plain.power) return null;
  const block = (w: Window) => w && { start: hours[w.from]!.start, end: hours[w.to - 1]!.start + HOUR };
  const warm = block(found.warm), rest = block(found.rest);
  return { id: [warm?.start, warm?.end, rest?.start, rest?.end, target].join('-'), target, warm, rest, usual: plain.paid, cost: plain.paid - gain, gain, price: plain.paid / plain.power };
}

/** Degrees the thermostat may differ at this moment, once someone has said yes. */
export const shiftAt = ({ warm, rest }: Pick<HeatingTip, 'warm' | 'rest'>, ms: number) =>
  warm && ms >= warm.start && ms < warm.end ? BAND : rest && ms >= rest.start && ms < rest.end ? -BAND : 0;

export const endOf = ({ warm, rest }: Pick<HeatingTip, 'warm' | 'rest'>) => Math.max(warm?.end ?? 0, rest?.end ?? 0);
