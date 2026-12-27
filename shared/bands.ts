import { startOfDay } from './time.ts';

/** Fixed price limits per kWh. A colour always means the same amount, on every day. */
export interface Band { to: number; name: 'laag' | 'klein' | 'duur' | 'zeer-duur'; color: string }

export const BANDS: [Band, Band, Band, Band] = [
  { to: 0.4, name: 'laag', color: '#4fc47f' },
  { to: 0.55, name: 'klein', color: '#ffd23f' },
  { to: 0.8, name: 'duur', color: '#ff8a34' },
  { to: Infinity, name: 'zeer-duur', color: '#ff3b30' }
];

export const PEAK_FROM = BANDS[0].to;
export const bandOf = (price: number): Band => BANDS.find((b) => price < b.to) ?? BANDS[3];

/**
 * Thickness on the clock, on the same scale every day. Most hours cost less than 40 cents, so differences
 * there get the most room; above that the colour already warns.
 */
export const sizeOf = (price: number) => (price < 0.4 ? Math.max(4, 4 + (price - 0.05) * 70) : Math.min(48, 28.5 + (price - 0.4) * 25));

const CHEAP = [47, 174, 107], ORDINARY = [214, 220, 78];

/** Within the lowest band the green gets lighter with the price, so a day without peaks still shows what is coming. */
export function colorOf(price: number): string {
  const band = bandOf(price);
  if (band !== BANDS[0]) return band.color;
  const share = Math.min(1, Math.max(0, (price - 0.05) / 0.35));
  return `rgb(${CHEAP.map((c, i) => Math.round(c + (ORDINARY[i]! - c) * share)).join(' ')})`;
}

/** Within a day less difference than this per kWh is not worth pointing out. */
const FLAT = 0.05;

/**
 * Start times of the most expensive hours of each day: the upper quarter between its lowest and highest price.
 * This compares with the day itself, while the colour keeps saying whether it really is a lot of money.
 */
export function dearestOf(prices: readonly { start: number; buy: number }[]): Set<number> {
  const days = Map.groupBy(prices, (p) => startOfDay(p.start));
  return new Set([...days.values()].flatMap((day) => {
    const all = day.map((p) => p.buy), top = Math.max(...all), spread = top - Math.min(...all);
    return spread < FLAT ? [] : day.filter((p) => p.buy >= top - spread / 4).map((p) => p.start);
  }));
}
