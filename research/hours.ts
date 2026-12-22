import { heatPumpCop } from '../shared/heat.ts';
import { pricesOf, RULES_2027, type Row } from './data.ts';

/** How often each part of the day holds the cheapest two hours to heat water, with grid power and without own sun. */
export function bestHours(period: Row[]) {
  const days = new Map<string, Row[]>();
  for (const r of period) days.set(r.date, [...(days.get(r.date) ?? []), r]);
  const groups: Record<string, { days: number; night: number; dawn: number; noon: number; evening: number; gain: number; gainOverSix: number }> = {};
  for (const list of days.values()) {
    if (list.length < 23) continue;
    const mean = list.reduce((n, r) => n + r.outside, 0) / list.length, sunny = list.reduce((n, r) => n + r.radiation, 0) / 1000;
    const kind = mean < 3 ? 'koud (onder 3 graden)' : mean < 10 ? (sunny > 2 ? 'fris met zon' : 'fris en grijs') : sunny > 3 ? 'zacht of warm met zon' : 'zacht en grijs';
    const g = (groups[kind] ??= { days: 0, night: 0, dawn: 0, noon: 0, evening: 0, gain: 0, gainOverSix: 0 });
    const cost = (k: number) => [k, k + 1].reduce((n, q) => n + (list[q] ? pricesOf(list[q]!, RULES_2027).buy / heatPumpCop(list[q]!.outside, 50) : 9), 0) / 2;
    let best = 0;
    for (let k = 1; k < 23; k++) if (cost(k) < cost(best)) best = k;
    const h = list[best]!.hour, mid = Array.from({ length: 23 }, (_, k) => cost(k)).reduce((a, b) => a + b, 0) / 23, six = list.findIndex((r) => r.hour === 6);
    g.days++;
    if (h < 5) g.night++; else if (h < 9) g.dawn++; else if (h < 17) g.noon++; else g.evening++;
    // 6 kWh of heat a day
    g.gain += 6 * (mid - cost(best)); g.gainOverSix += 6 * (cost(six) - cost(best));
  }
  for (const g of Object.values(groups)) { g.gain = Math.round((g.gain / g.days) * 100) / 100; g.gainOverSix = Math.round((g.gainOverSix / g.days) * 100) / 100; }
  return groups;
}
