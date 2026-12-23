import { fullTank, heatPumpCop, tankStore, type Tank } from './heat.ts';
import { HOUR, localHour } from './time.ts';
import type { Load } from './types.ts';

/** Heat a household takes from the tank per day in kWh, and how that is spread over the hours. Typical amounts, not measured. */
export const PER_DAY = 6;
export const DRAW = [0, 0, 0, 0, 0, 0, 0.1, 0.27, 0.13, 0.03, 0.02, 0.02, 0.04, 0.02, 0.01, 0.01, 0.02, 0.05, 0.08, 0.05, 0.03, 0.08, 0.04, 0];

/** Assumed when nothing else is known: 200 litres. At least 60% of a full tank always stays hot. */
export const TYPICAL = { litres: 200, reserve: 0.6, power: 1.8, tau: 110 };
/** This many degrees below the set temperature there is something to heat. */
export const COOLED = 5;

/**
 * Heating the water once, up to the temperature the heat pump is set to. WattF only looks for another moment: `latest` is
 * the last hour at which enough hot water is left. Nothing here changes a temperature or the legionella cycle.
 */
export function boilerLoad(water: { temperature: number; target: number; litres?: number }, now: number, outside: (ms: number) => number): Pick<Load, 'kwh' | 'hours' | 'latest' | 'effort'> | null {
  if (water.target - water.temperature < COOLED) return null;
  const tank: Tank = { ...TYPICAL, litres: water.litres ?? TYPICAL.litres, target: water.target };
  const first = Math.floor(now / HOUR) * HOUR, starts = Array.from({ length: 48 }, (_, i) => first + i * HOUR);
  const level = fullTank(tank, water.temperature);
  // the rest of this hour counts as a whole one, to stay on the safe side
  const store = tankStore(tank, level, starts.map((ms) => PER_DAY * DRAW[Math.floor(localHour(ms))]!), starts.map(outside), 0);
  let left = level, latest = now;
  for (let i = 0; i + 1 < starts.length; i++) {
    left = store.next(left, 0, i);
    if (left < store.floor(i)) break;
    latest = starts[i + 1]!;
  }
  const cop = (ms: number) => heatPumpCop(outside(ms), tank.target), kwh = (fullTank(tank) - level) / cop(now);
  return { kwh, hours: Math.max(1, Math.ceil((kwh / tank.power) * 4)) / 4, latest, effort: (at) => cop(now) / cop(at) };
}
