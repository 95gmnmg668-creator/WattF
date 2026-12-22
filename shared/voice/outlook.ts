import { PEAK_FROM } from '../bands.ts';
import { HOUR, startOfDay } from '../time.ts';
import type { PriceSlot, WeatherHour } from '../types.ts';

export interface Block { start: number; end: number; price: number }
export interface PeakBlock extends Block { /** Start of the dearest hour. */ top: number }
export interface Outlook {
  /** false when any price in it is WattF's own estimate. */
  known: boolean;
  cheapest: Block;
  /** The most expensive stretch above the peak limit, or null on a day without a peak. */
  peak: PeakBlock | null;
  /** Difference between the dearest and the cheapest hour. */
  spread: number;
  coldest: number | null;
  warmest: number | null;
  /** Hours in which panels produce well. */
  sunny: Block | null;
  fog: boolean;
  /** Rain or snow for a good part of the time. */
  wet: boolean;
  wind: number | null;
}

const SUNNY = 300, CHEAP_HOURS = 3;

/** Prices and weather between two moments, in the few facts someone can remember after hearing them once. */
export function outlook(from: number, to: number, prices: PriceSlot[], weather: WeatherHour[]): Outlook | null {
  const slots = prices.filter((p) => p.end > from && p.start < to);
  if (!slots.length) return null;
  const hours: Block[] = [];
  for (let start = Math.floor(from / HOUR) * HOUR; start < to; start += HOUR) {
    const inside = slots.filter((p) => p.start < start + HOUR && p.end > start);
    if (inside.length) hours.push({ start, end: start + HOUR, price: inside.reduce((n, p) => n + p.buy, 0) / inside.length });
  }
  const size = Math.min(CHEAP_HOURS, hours.length), average = (list: Block[]) => list.reduce((n, h) => n + h.price, 0) / list.length;
  let cheapest = hours.slice(0, size);
  for (let i = 1; i + size <= hours.length; i++) if (average(hours.slice(i, i + size)) < average(cheapest) - 1e-9) cheapest = hours.slice(i, i + size);

  let peak: PeakBlock | null = null, run: PeakBlock | null = null;
  for (const h of hours) {
    if (h.price < PEAK_FROM) { run = null; continue; }
    run = !run ? { ...h, top: h.start } : { start: run.start, end: h.end, price: Math.max(run.price, h.price), top: h.price > run.price ? h.start : run.top };
    if (!peak || run.price >= peak.price || run.start === peak.start) peak = run;
  }
  const sky = weather.filter((w) => w.start + HOUR > from && w.start < to), sun = sky.filter((w) => w.radiation >= SUNNY);
  // only the first stretch: from noon onwards the next 24 hours also touch tomorrow's sun
  const gap = sun.findIndex((w, i) => i > 0 && w.start - sun[i - 1]!.start > 3 * HOUR), first = gap < 0 ? sun : sun.slice(0, gap);
  const amounts = hours.map((h) => h.price), warmth = sky.map((w) => w.temperature);
  return {
    known: slots.every((p) => p.known), peak, spread: Math.max(...amounts) - Math.min(...amounts),
    cheapest: { start: cheapest[0]!.start, end: cheapest.at(-1)!.end, price: average(cheapest) },
    coldest: warmth.length ? Math.min(...warmth) : null, warmest: warmth.length ? Math.max(...warmth) : null,
    sunny: first.length ? { start: first[0]!.start, end: first.at(-1)!.start + HOUR, price: 0 } : null,
    fog: sky.filter((w) => w.code === 45 || w.code === 48).length >= 3,
    wet: sky.filter((w) => w.code >= 51).length >= Math.max(3, sky.length / 4),
    wind: sky.length ? sky.reduce((n, w) => n + w.wind, 0) / sky.length : null
  };
}

export const restOfToday = (now: number) => [now, startOfDay(now, 1)] as const;
export const tomorrow = (now: number) => [startOfDay(now, 1), startOfDay(now, 2)] as const;
