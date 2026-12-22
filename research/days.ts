import { planDay, type DayInput, type DayPlan } from '../shared/dayplan.ts';
import { fullTank } from '../shared/heat.ts';
import { pricesOf, RULES_2027, type Row } from './data.ts';
import { BASE, DEFAULTS, DRAW } from './simulate.ts';

/** Plays one real day from midnight, with everything ready to be planned. */
export function realDay(all: Row[], date: string, change: Partial<DayInput> = {}): { rows: Row[]; plan: DayPlan } {
  const rows = all.filter((r) => r.date === date), hour = (h: number) => rows.findIndex((r) => r.hour === h), awake = (i: number) => rows[i]!.hour >= 7 && rows[i]!.hour < 23;
  const n = rows.length, cool = rows.reduce((s, r) => s + r.outside, 0) / n < 14;
  const plan = planDay({
    hours: rows.map((r) => ({ start: r.start, ...pricesOf(r, RULES_2027), use: BASE[r.hour]!, sun: (DEFAULTS.kwp * 0.85 * r.radiation) / 1000 })),
    outside: rows.map((r) => r.outside), radiation: rows.map((r) => r.radiation),
    tank: { spec: DEFAULTS.tank, level: fullTank(DEFAULTS.tank) * 0.6, draw: rows.map((r) => DEFAULTS.hotWater * DRAW[r.hour]!) },
    ...(cool ? { house: { spec: DEFAULTS.house, inside: 20, comfort: 20, band: 0.5 } } : {}),
    jobs: [
      { id: 'dishwasher', kwh: 1, hours: 2, from: hour(8), to: hour(17) },
      { id: 'washer', kwh: 0.8, hours: 2, from: hour(9), to: hour(20) },
      { id: 'dryer', kwh: 1.6, hours: 2, from: hour(11), to: n, after: 'washer', allowed: awake }
    ],
    inverter: true, worth: 0.05, operable: ['boiler', 'heating', 'dishwasher', 'solar'], ...change
  });
  return { rows, plan };
}
