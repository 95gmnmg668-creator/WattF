/** One hour of the plan. Prices in euros per kWh, power in kW. */
export interface Hour { start: number; buy: number; sell: number; use: number; sun: number }

/** Extra cost of `power` kW during this hour, on top of what the house already does. Own surplus costs what feeding it back would bring in. */
export function extraCost(hour: Hour, power: number): number {
  const net = hour.use - hour.sun, cost = (n: number) => n * (n > 0 ? hour.buy : hour.sell);
  return cost(net + power) - cost(net);
}

/**
 * An hour as the devices see it when the solar inverter can be limited: feeding back never costs money, and the panels
 * are off when taking power from the grid brings in money.
 */
export const steered = (hour: Hour): Hour => ({ ...hour, sell: Math.max(0, hour.sell), sun: hour.buy < 0 ? 0 : hour.sun });

/**
 * Something that keeps heat: a water tank or the house itself. `level` is what it holds now, a temperature or kWh.
 * The plan picks a power per hour so that the level stays between `floor` and `ceiling` for the least money.
 */
export interface Store {
  level: number;
  floor: (index: number) => number;
  ceiling: (index: number) => number;
  /** Powers the device can run at, in kW. 0 is always allowed. */
  powers: number[];
  /** Highest power per hour, when something else takes part of the time. */
  limit?: (index: number) => number;
  next: (level: number, power: number, index: number) => number;
  /** What one unit of level is still worth when the plan ends, in euros. */
  endValue: number;
}

export interface StorePlan { powers: number[]; levels: number[]; cost: number }

const POINTS = 41;
// Being outside the limits is allowed when it cannot be avoided, but always costs more than any price
const OUTSIDE = 50;

/** Finds the cheapest plan by working back from the last hour (dynamic programming). */
export function planStore(store: Store, hours: Hour[]): StorePlan {
  const n = hours.length;
  if (!n) return { powers: [], levels: [store.level], cost: 0 };
  let low = store.level, high = store.level;
  for (let i = 0; i < n; i++) { low = Math.min(low, store.floor(i)); high = Math.max(high, store.ceiling(i)); }
  const size = Math.max((high - low) / (POINTS - 1), 1e-6), powers = [...new Set([0, ...store.powers])];
  const value = Array.from({ length: n + 1 }, () => new Float64Array(POINTS));
  for (let k = 0; k < POINTS; k++) value[n]![k] = -(low + k * size) * store.endValue;

  const at = (row: Float64Array, level: number) => {
    const x = Math.max(0, Math.min(POINTS - 1, (level - low) / size)), k = Math.min(POINTS - 2, Math.floor(x));
    return row[k]! + (row[k + 1]! - row[k]!) * (x - k);
  };
  const choice = hours.map((_, i) => powers.map((p) => Math.min(p, store.limit?.(i) ?? p))), price = hours.map((h, i) => choice[i]!.map((p) => extraCost(h, p)));
  const best = (level: number, i: number) => {
    let cost = Infinity, pick = 0, to = level;
    for (let a = 0; a < powers.length; a++) {
      const next = store.next(level, choice[i]![a]!, i);
      const outside = Math.max(0, store.floor(i) - next, next - store.ceiling(i));
      const total = price[i]![a]! + outside * OUTSIDE + at(value[i + 1]!, next);
      if (total < cost - 1e-9) { cost = total; pick = a; to = next; }
    }
    return { cost, pick, to };
  };
  for (let i = n - 1; i >= 0; i--) for (let k = 0; k < POINTS; k++) value[i]![k] = best(low + k * size, i).cost;

  const plan: StorePlan = { powers: [], levels: [store.level], cost: 0 };
  let level = store.level;
  for (let i = 0; i < n; i++) {
    const { pick, to } = best(level, i);
    plan.powers.push(choice[i]![pick]!); plan.levels.push(to); plan.cost += price[i]![pick]!;
    level = to;
  }
  return plan;
}

/** Follows a fixed rule instead of a plan, to compare with. */
export function runStore(store: Store, rule: (level: number, index: number) => number, hours: number): { powers: number[]; levels: number[] } {
  const powers: number[] = [], levels = [store.level];
  for (let i = 0; i < hours; i++) {
    const power = Math.max(0, rule(levels[i]!, i));
    powers.push(power); levels.push(store.next(levels[i]!, power, i));
  }
  return { powers, levels };
}
