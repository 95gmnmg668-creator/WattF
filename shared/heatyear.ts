import type { HeatYear } from './types.ts';

/** Above this outside temperature a house needs no heating: sun, people and appliances are enough. */
const WARM_ENOUGH = 16;
/** With less than this in a month, whole kWh and the hours of standing by weigh too much. */
const LEAST = 50;
/** Degree days in a month with too little cold to compare by. */
const MILD = 60;
/** Wind, sun and visitors easily make a tenth of difference. */
const SAME = 0.1;
/** From here it is worth a message: this part more, and at least this many euros. */
const CLEAR = 0.2, WORTH = 5;

/** "2026-11" and a number of months later or earlier. */
export function monthAfter(month: string, by: number): string {
  const n = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}

/** The last finished month that can stand next to the same month a year earlier. `today` is a local date. */
export function comparable(used: Record<string, number>, today: string): string | null {
  for (let back = 1; back < 12; back++) {
    const month = monthAfter(today.slice(0, 7), -back);
    if ((used[month] ?? 0) >= LEAST && (used[monthAfter(month, -12)] ?? 0) >= LEAST) return month;
  }
  return null;
}

/** How much cold there was to heat against, from the average temperature of each day. */
export const cold = (days: number[]) => days.reduce((sum, t) => sum + Math.max(0, WARM_ENOUGH - t), 0);

/**
 * What the heating used in a month, next to the same month a year earlier in the weather of this year. It shows that
 * something changed, not what: a warmer room or more people at home count as well.
 */
export function heatYear({ month, used, days, daysBefore, price, today }: { month: string; used: Record<string, number>; /** Average outside temperature of each day. */ days: number[]; daysBefore: number[]; /** An ordinary price per kWh. */ price: number | null; today: string }): HeatYear | null {
  const now = cold(days), then = cold(daysBefore), kwh = used[month], last = used[monthAfter(month, -12)];
  if (kwh == null || last == null || now < MILD || then < MILD) return null;
  const before = last * (now / then), share = kwh / before - 1, extra = price == null ? null : (kwh - before) * price;
  return {
    month, kwh, before, share, extra,
    verdict: Math.abs(share) < SAME ? 'same' : share > 0 ? 'more' : 'less',
    // old news is no message
    tell: share >= CLEAR && extra != null && extra >= WORTH && month === monthAfter(today.slice(0, 7), -1)
  };
}
