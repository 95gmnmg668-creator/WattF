import { extraCost, type Hour } from '../shared/store.ts';
import { pricesOf, RULES_2027, type Row } from './data.ts';
import { heatPumpCop } from '../shared/heat.ts';
import { BASE } from './simulate.ts';

const hour = (r: Row, kwp: number): Hour => ({ start: r.start, ...pricesOf(r, RULES_2027), use: BASE[r.hour]!, sun: (kwp * 0.85 * r.radiation) / 1000 });

/** What one appliance run gains by waiting, for every day of the year: from when it is ready until `latest` hours later. */
export function waiting(period: Row[], run: { kwh: number; hours: number; ready: number; latest: number; kwp?: number }): number[] {
  const gains: number[] = [];
  period.forEach((r, i) => {
    if (r.hour !== run.ready || i + run.latest > period.length) return;
    const cost = (s: number) => { let c = 0; for (let k = s; k < s + run.hours; k++) c += extraCost(hour(period[k]!, run.kwp ?? 5), run.kwh / run.hours); return c; };
    let least = Infinity;
    for (let s = i; s + run.hours <= i + run.latest; s++) least = Math.min(least, cost(s));
    gains.push(cost(i) - least);
  });
  return gains;
}

/** Yearly gain and number of days waited when WattF only waits above a minimum gain. */
export function thresholds(gains: number[], limits: number[]) {
  return Object.fromEntries(limits.map((l) => { const kept = gains.filter((g) => g >= l && g > 0.001); return [l, { euro: Math.round(kept.reduce((a, b) => a + b, 0)), dagen: kept.length }]; }));
}

/** Hours per year above or below a price that a household pays. */
export function priceHours(period: Row[]) {
  const buy = period.map((r) => pricesOf(r, RULES_2027).buy), sell = period.map((r) => pricesOf(r, RULES_2027).sell), count = (f: (p: number) => boolean, list = buy) => list.filter(f).length;
  const days = (f: (p: number) => boolean) => new Set(period.filter((_, i) => f(buy[i]!)).map((r) => r.date)).size;
  return {
    gemiddeld: Math.round((buy.reduce((a, b) => a + b, 0) / buy.length) * 1000) / 1000, 'uren boven 0,40': count((p) => p > 0.4), 'dagen met een uur boven 0,40': days((p) => p > 0.4), 'uren boven 0,55': count((p) => p > 0.55),
    'dagen met een uur boven 0,55': days((p) => p > 0.55), 'uren boven 1,00': count((p) => p > 1), 'uren afname onder 0': count((p) => p < 0), 'uren teruglevering onder 0': count((p) => p < 0, sell)
  };
}

/**
 * Yearly cost of the weekly hot cycle against legionella: a 200 litre tank from 50 to 62 degrees in one hour.
 * The cycle itself always happens, only its moment differs. `element` is the case where electric heating does the last part.
 */
export function hotCycle(period: Row[], element: boolean) {
  const heat = 200 * 0.001163 * 12, power = (r: Row) => heat / (element ? 1 : heatPumpCop(r.outside, 60)), costs = period.map((r) => extraCost(hour(r, 5), power(r)));
  const weeks: number[][] = [];
  period.forEach((r, i) => { if (r.weekday === 1 && r.hour === 0 && i + 168 <= period.length) weeks.push(costs.slice(i, i + 168)); });
  const total = (pick: (week: number[]) => number) => weeks.reduce((n, week) => n + pick(week), 0);
  return { 'maandag 02:00': total((w) => w[2]!), 'maandag 13:00': total((w) => w[13]!), 'maandag 20:00': total((w) => w[20]!), 'goedkoopste uur van maandag': total((w) => Math.min(...w.slice(0, 24))), 'goedkoopste uur van de week': total((w) => Math.min(...w)) };
}

/** What using 1 kWh costs from the grid at the average price of the year and in its most expensive hour. */
export function priceOfOne(period: Row[]) {
  const buy = period.map((r) => pricesOf(r, RULES_2027).buy);
  return { gemiddeld: buy.reduce((a, b) => a + b, 0) / buy.length, hoogste: Math.max(...buy), laagste: Math.min(...buy) };
}
