import { HOUR } from '../shared/time.ts';
import type { MarketSlot } from '../shared/tariff.ts';
import type { PriceSlot, Settings, WeatherHour } from '../shared/types.ts';
import { DEFAULTS } from '../server/settings.ts';

/** Midnight in Amsterdam on an ordinary winter day after the end of netting. */
export const MIDNIGHT = Date.UTC(2027, 0, 12, 23);
export const at = (hour: number) => MIDNIGHT + hour * HOUR;
export const settings = (patch: Partial<Settings> = {}): Settings => ({ ...DEFAULTS, ...patch });
export const slots = (buy: number[], sell = (b: number) => b - 0.13, known = 48): PriceSlot[] =>
  buy.map((b, i) => ({ start: at(i), end: at(i + 1), market: b - 0.13, buy: b, sell: sell(b), known: i < known }));
export const market = (from: number, count: number, price: (i: number) => number): MarketSlot[] =>
  Array.from({ length: count }, (_, i) => ({ start: from + i * HOUR, end: from + (i + 1) * HOUR, market: price(i), known: true }));
export const weather = (from: number, count: number, patch: (i: number) => Partial<WeatherHour> = () => ({})): WeatherHour[] =>
  Array.from({ length: count }, (_, i) => ({ start: from + i * HOUR, temperature: 7, radiation: 0, wind: 15, code: 3, isDay: true, ...patch(i) }));
