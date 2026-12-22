import { BANDS, PEAK_FROM } from './bands.ts';
import { HOUR, localHour, nextLocalHour } from './time.ts';
import type { Advice, Load, Peak, Plan, PriceSlot, Settings, Tip } from './types.ts';

/** Expected use and solar production in kW. */
export interface Flow { use: number; sun: number }
export type Forecast = (ms: number) => Flow;

const STEP = HOUR / 4;
/** Devices with a tip of their own, in the order in which they are shown. */
const TIPS = ['dishwasher', 'boiler'];
/** Below this many euros another moment is not worth mentioning, whatever the tip is about. */
export const WORTH_A_TIP = 0.1;
/** Only when every kWh before the dishwasher has to be done costs at least this much, it may be done later. */
export const EXTREME = BANDS[2].to;

export const slotAt = (prices: PriceSlot[], ms: number) => prices.find((p) => ms >= p.start && ms < p.end);

/** Euros per hour for a net power in kW. */
export const costOf = (net: number, price: PriceSlot) => net * (net > 0 ? price.buy : price.sell);

/** Extra cost of a load that starts at `start`. null when prices for part of the run are missing. */
export function runCost(load: Pick<Load, 'kwh' | 'hours' | 'effort'>, start: number, prices: PriceSlot[], forecast: Forecast): number | null {
  const power = (load.kwh * (load.effort?.(start) ?? 1)) / load.hours, steps = Math.round(load.hours * 4);
  let sum = 0;
  for (let q = 0; q < steps; q++) {
    const at = start + q * STEP, price = slotAt(prices, at);
    if (!price) return null;
    const flow = forecast(at), net = flow.use - flow.sun;
    sum += (costOf(net + power, price) - costOf(net, price)) / 4;
  }
  return sum;
}

function adviseLoad(load: Load, now: number, known: PriceSlot[], forecast: Forecast, settings: Settings): Advice | null {
  const costNow = runCost(load, now, known, forecast);
  if (costNow == null) return null;
  const dishwasher = load.id === 'dishwasher', end = known.at(-1)?.end ?? now;
  const startsBefore = (deadline: number) => {
    const options: { at: number; cost: number }[] = [];
    for (let at = Math.ceil(now / HOUR) * HOUR; at + load.hours * HOUR <= Math.min(end, deadline); at += HOUR) {
      if (dishwasher && !settings.dishwasherNight && (localHour(at) < 7 || localHour(at) >= 23)) continue;
      if (load.awake && !(localHour(at) >= 7 && localHour(at) + load.hours <= 23)) continue;
      const cost = runCost(load, at, known, forecast);
      if (cost != null) options.push({ at, cost });
    }
    return options;
  };
  const ready = dishwasher && settings.dishwasherReady != null ? nextLocalHour(now, settings.dishwasherReady) : load.latest != null ? load.latest + load.hours * HOUR : end;
  let options = startsBefore(ready);
  if (dishwasher && ready < end && Math.min(costNow, ...options.map((o) => o.cost)) >= EXTREME * load.kwh) options = startsBefore(nextLocalHour(ready, 17));
  const most = Math.max(0, ...options.map((o) => costNow - o.cost));
  // the first moment that saves nearly as much as the very best one
  const best = most >= 0.005 ? options.find((o) => costNow - o.cost >= most * 0.9) : undefined;
  const hour = localHour(now), relaxed = !settings.home || hour < 7 || hour >= 22;
  return {
    id: load.id, name: load.name, costNow, bestAt: best?.at ?? null, costBest: best?.cost ?? costNow,
    gain: best ? costNow - best.cost : 0, wait: !!best && most >= Math.max(WORTH_A_TIP, relaxed ? settings.worthNight : settings.worthDay)
  };
}

export function makePlan(now: number, prices: PriceSlot[], forecast: Forecast, loads: Load[], settings: Settings): Plan {
  const firstUnknown = prices.findIndex((p) => p.end > now && !p.known);
  const known = (firstUnknown < 0 ? prices : prices.slice(0, firstUnknown)).filter((p) => p.end > now);
  const extra = (p: PriceSlot) => {
    const flow = forecast(Math.max(now, p.start));
    return flow.use - flow.sun < 0 ? p.sell : p.buy;
  };
  const advice = loads.map((l) => adviseLoad(l, now, known, forecast, settings)).filter((a) => a != null);

  const flow = forecast(now), current = slotAt(prices, now);
  // surplus only counts as "use it now" when feeding it back brings in little
  const surplus = flow.sun - flow.use > 0.8 && !!current && current.sell < 0.15;

  const tips: Tip[] = surplus ? [] : TIPS.flatMap((id) => {
    const a = advice.find((x) => x.id === id && x.bestAt != null && x.gain >= WORTH_A_TIP - 1e-9 && loads.some((l) => l.id === id && l.ready));
    return a ? [{ id, name: a.name, now: a.costNow, later: a.costBest, at: a.bestAt!, price: extra(slotAt(known, a.bestAt!)!), gain: a.gain }] : [];
  });

  let peak: Peak | null = null;
  for (const p of known) {
    if (p.start >= now + 24 * HOUR) break;
    const price = extra(p);
    if (price >= PEAK_FROM) {
      if (!peak) peak = { start: p.start, end: p.end, top: price, active: p.start <= now };
      else { peak.end = p.end; peak.top = Math.max(peak.top, price); }
    } else if (peak) break;
  }

  // the start time that saves most, with every device that should wait for it. A device with its own tip only counts during a peak
  const groups = new Map<number, Advice[]>();
  for (const a of advice) if (a.wait && a.bestAt != null && (peak?.active || !tips.some((t) => t.id === a.id))) groups.set(a.bestAt, [...(groups.get(a.bestAt) ?? []), a]);
  const total = (list: Advice[]) => list.reduce((n, a) => n + a.gain, 0);
  const waiting = surplus ? undefined : [...groups.entries()].sort((a, b) => total(b[1]) - total(a[1]))[0];
  const chosen = loads.filter((l) => !waiting || waiting[1].some((a) => a.id === l.id));
  // together in one run: devices share the same solar surplus
  const kwh = chosen.reduce((n, l) => n + l.kwh, 0);
  const together = { kwh, hours: Math.max(0.25, ...chosen.map((l) => l.hours)), effort: (at: number) => (kwh ? chosen.reduce((n, l) => n + l.kwh * (l.effort?.(at) ?? 1), 0) / kwh : 1) };
  const costNow = runCost(together, now, known, forecast) ?? 0;
  let laterAt: number | null = waiting?.[0] ?? null;
  if (!waiting) {
    let worst = costNow;
    for (let at = Math.ceil(now / HOUR) * HOUR; at < now + 24 * HOUR; at += HOUR) {
      const cost = runCost(together, at, known, forecast);
      if (cost != null && cost > worst + 0.05) { worst = cost; laterAt = at; }
    }
  }
  const later = laterAt == null ? null : runCost(together, laterAt, known, forecast);
  const laterSlot = laterAt == null ? undefined : slotAt(known, laterAt);

  const ring = prices.filter((p) => p.end > now && p.start < Math.floor(now / HOUR) * HOUR + 24 * HOUR)
    .map((p) => {
      const flow = forecast(Math.max(now, p.start)), net = flow.use - flow.sun;
      return { start: p.start, end: p.end, price: extra(p), known: p.known, cost: costOf(net, p), exporting: net < 0, use: flow.use };
    });

  return {
    mood: surplus ? 'use' : waiting ? 'wait' : 'fine', advice,
    group: { names: chosen.map((l) => l.name), now: costNow, later, laterAt, laterPrice: laterSlot ? extra(laterSlot) : null }, tips, peak, ring
  };
}
