import { HOUR, localDate, localHour } from './time.ts';
import type { MarketSlot } from './tariff.ts';
import type { WeatherHour } from './types.ts';

/**
 * Estimates market prices for hours that are not published yet, from past hours with similar weather.
 * Little wind, little sun and cold weather resemble expensive hours; the past days supply the amounts.
 */
export function estimatePrices(from: number, to: number, past: MarketSlot[], weather: WeatherHour[]): MarketSlot[] {
  const byHour = new Map(weather.map((w) => [w.start, w]));
  const history = past.filter((p) => p.known && p.start < from).map((p) => ({
    price: p.market, start: p.start, hour: localHour(p.start), weekend: isWeekend(p.start), weather: byHour.get(Math.floor(p.start / HOUR) * HOUR)
  }));
  if (!history.length) return [];
  const out: MarketSlot[] = [];
  for (let start = from; start < to; start += HOUR) {
    const hour = localHour(start), sky = byHour.get(start), weekend = isWeekend(start);
    let sum = 0, weight = 0;
    for (const h of history) {
      const apart = Math.min(Math.abs(h.hour - hour), 24 - Math.abs(h.hour - hour));
      if (apart > 1) continue;
      let distance = apart * apart + (h.weekend === weekend ? 0 : 0.5) + (start - h.start) / (10 * 24 * HOUR);
      if (sky && h.weather) {
        distance += ((sky.wind - h.weather.wind) / 8) ** 2 + ((sky.radiation - h.weather.radiation) / 150) ** 2 + ((sky.temperature - h.weather.temperature) / 5) ** 2;
      }
      const w = Math.exp(-distance / 2);
      sum += w * h.price; weight += w;
    }
    // no comparable hour at all: the plain average is more honest than a guess from rounding noise
    const market = weight > 1e-9 ? sum / weight : history.reduce((n, h) => n + h.price, 0) / history.length;
    out.push({ start, end: start + HOUR, market, known: false });
  }
  return out;
}

function isWeekend(ms: number): boolean {
  const day = new Date(localDate(ms) + 'T12:00:00Z').getUTCDay();
  return day === 0 || day === 6;
}
