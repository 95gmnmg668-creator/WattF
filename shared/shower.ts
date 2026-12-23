import { TYPICAL } from './boiler.ts';
import { PEAK_FROM } from './bands.ts';
import { fullTank, heatPumpCop } from './heat.ts';
import { runCost, slotAt, WORTH_A_TIP, type Forecast } from './plan.ts';
import { HOUR, localHour } from './time.ts';
import type { PriceSlot, ShowerTip } from './types.ts';

/** Heat of one average shower in kWh: 57 litres (CBS, Watergebruik Thuis 2021), from 10 to 38 degrees. */
export const SHOWER = 57 * 0.001163 * 28;
/** The tip looks at the coming hours in which people usually shower. */
const AHEAD = 12, AWAKE = [7, 23] as const;
/** A later hour may be this many euros cheaper and now is still a good moment. */
const NEARLY = 0.02;

/**
 * Whether now is a good moment to shower. The money is not spent while showering but right after it, when the heat pump warms
 * the tank up again, so this holds for a boiler that does so by itself. null when an hour later is cheaper, when showering
 * would leave too little hot water, or when the dearest hour ahead costs hardly more.
 */
export function showerTip(water: { temperature: number; target: number; litres?: number }, now: number, prices: PriceSlot[], forecast: Forecast, outside: (ms: number) => number): ShowerTip | null {
  const awake = (ms: number) => localHour(ms) >= AWAKE[0] && localHour(ms) < AWAKE[1], price = slotAt(prices, now);
  if (!awake(now) || !price?.known || price.buy >= PEAK_FROM) return null;
  const tank = { ...TYPICAL, litres: water.litres ?? TYPICAL.litres, target: water.target };
  if (fullTank(tank, water.temperature) - SHOWER < tank.reserve * fullTank(tank)) return null;
  const known = prices.filter((p) => p.known);
  const cost = (ms: number) => { const kwh = SHOWER / heatPumpCop(outside(ms), tank.target); return runCost({ kwh, hours: Math.ceil((kwh / tank.power) * 4) / 4 }, ms, known, forecast); };
  const costNow = cost(now), later: { at: number; cost: number }[] = [];
  for (let at = Math.ceil((now + 1) / HOUR) * HOUR; at <= now + AHEAD * HOUR; at += HOUR) {
    const c = awake(at) ? cost(at) : null;
    if (c != null) later.push({ at, cost: c });
  }
  if (costNow == null || !later.length) return null;
  const dearest = later.reduce((a, b) => (b.cost > a.cost ? b : a));
  if (costNow > Math.min(...later.map((l) => l.cost)) + NEARLY || dearest.cost - costNow < WORTH_A_TIP) return null;
  return { now: costNow, later: dearest.cost, at: dearest.at };
}
