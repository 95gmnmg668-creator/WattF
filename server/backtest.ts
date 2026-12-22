// Compares estimated prices with what they turned out to be, on recent real days.
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { estimatePrices } from '../shared/estimate.ts';
import { fetchMarket } from './sources/prices.ts';
import { fetchWeather } from './sources/weather.ts';
import { DEFAULT_PLACE } from './config.ts';

const now = Date.now(), days = 7;
const { slots } = await fetchMarket(startOfDay(now, -14), startOfDay(now, 1));
const weather = await fetchWeather(DEFAULT_PLACE);
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
const cents = (n: number) => (n * 100).toFixed(1).padStart(5);
console.log('dag         schatting  gisteren  (gemiddelde fout in cent per kWh)');
const all: [number, number][] = [];
for (let d = -days + 1; d <= 0; d++) {
  const from = startOfDay(now, d), to = startOfDay(now, d + 1);
  const real = slots.filter((s) => s.start >= from && s.start < to), past = slots.filter((s) => s.start < from);
  const guess = new Map(estimatePrices(from, to, past, weather).map((s) => [s.start, s.market]));
  const before = new Map(past.map((s) => [s.start + 24 * HOUR, s.market]));
  const ours = mean(real.map((s) => Math.abs(s.market - (guess.get(s.start) ?? NaN))));
  const naive = mean(real.filter((s) => before.has(s.start)).map((s) => Math.abs(s.market - before.get(s.start)!)));
  all.push([ours, naive]);
  console.log(localDate(from), '    ', cents(ours), '   ', cents(naive));
}
console.log('gemiddeld      ', cents(mean(all.map((a) => a[0]))), '   ', cents(mean(all.map((a) => a[1]))));
