import { DRAW, PER_DAY, TYPICAL } from './boiler.ts';
import { heatPumpCop } from './heat.ts';
import { list } from './format.ts';
import { costOf, slotAt, WORTH_A_TIP, type Forecast } from './plan.ts';
import { HOUR, localHour, nextLocalHour } from './time.ts';
import type { BoostOption, BoostQuestion, PriceSlot, WeatherHour } from './types.ts';

/**
 * Heating the water once more, by setting the boiler warmer for a while and back afterwards. Not with the powerful mode
 * of Daikin: that one uses the electric element, which takes two to three times as much power.
 */
export const RAISE = 55;
/** In the cold a heat pump gets no further than this without the element. Daikin gives no temperature for "cold", so this is a choice. */
const COLD = 5, COLD_WATER = 50;
/**
 * So many degrees below the set temperature the heat pump starts. Similar models come with 8, an installer may have changed
 * it and Daikin does not tell. One guess would make a saving hang on half a degree, so WattF takes the average of these.
 */
const STARTS = [4, 6, 8, 10];
const STEP = HOUR / 4, ROOM = 18, WATER = 0.001163;
/** Without a start within this time nothing will come of it. */
export const PATIENCE = HOUR;

export interface BoostInput {
  water: { temperature: number; target: number; litres?: number };
  now: number;
  prices: PriceSlot[];
  forecast: Forecast;
  outside: (ms: number) => number;
}

/** How warm the water gets: never past what the heat pump does alone. */
export const aimAt = (outside: number, target: number) => Math.max(target, outside < COLD ? COLD_WATER : RAISE);

/** What heating the water costs until the last known price, with a boost at `at` or without one. Typical use of hot water, so an estimate. */
function costs({ water, now, prices, forecast, outside }: BoostInput, below: number, at: number | null, aim: number) {
  const known = prices.filter((p) => p.known && p.end > now), holds = (water.litres ?? TYPICAL.litres) * WATER;
  const cheap = known.map((p) => p.buy).sort((a, b) => a - b), usual = Math.max(0.01, cheap[Math.floor(cheap.length * 0.3)] ?? 0.01);
  let level = water.temperature, on = false, boost = at != null, started = false, paid = 0;
  for (let t = Math.floor(now / STEP) * STEP; ; t += STEP) {
    const price = slotAt(known, Math.max(t, now));
    if (!price) break;
    const active = boost && t >= at!;
    if (level <= (active ? RAISE : water.target) - below) on = true;
    if (active && on) started = true;
    if (active && !started && t >= at! + PATIENCE) boost = false;
    const goal = active ? aim : water.target;
    if (on) {
      const air = outside(t), cop = air < COLD && level >= COLD_WATER ? 1 : heatPumpCop(air, goal);
      const power = Math.min(TYPICAL.power, (Math.max(0, goal - level) * holds) / cop / (STEP / HOUR));
      const flow = forecast(t), net = flow.use - flow.sun;
      paid += (costOf(net + power, price) - costOf(net, price)) * (STEP / HOUR);
      level += (power * cop * (STEP / HOUR)) / holds;
      if (level >= goal - 0.01) { on = false; if (active) boost = false; }
    }
    level -= ((PER_DAY * DRAW[Math.floor(localHour(t))]!) / holds + (level - ROOM) / TYPICAL.tau) * (STEP / HOUR);
  }
  // hot water that is left at the end saves heating later
  return { cost: paid - (level * holds * usual) / heatPumpCop(outside(now), water.target), started };
}

/** The coming hours in which a boost can start, with what each of them does to the bill. Empty when there is no room above the set temperature. */
export function boostOptions(input: BoostInput): BoostOption[] {
  const { now, prices, water } = input;
  if (water.target >= RAISE) return [];
  const usual = STARTS.map((below) => costs(input, below, null, 0).cost), end = prices.filter((p) => p.known).at(-1)?.end ?? now, options: BoostOption[] = [];
  const add = (at: number) => {
    const aim = aimAt(input.outside(at), water.target), runs = STARTS.map((below) => costs(input, below, at, aim));
    options.push({ at, aim, gain: runs.reduce((sum, r, i) => sum + usual[i]! - r.cost, 0) / runs.length, starts: runs.filter((r) => r.started).length > runs.length / 2 });
  };
  if (slotAt(prices, now)?.known) add(now);
  // at least two hours of prices have to follow, otherwise nobody knows what it replaces
  for (let at = Math.floor(now / HOUR) * HOUR + HOUR; at + 2 * HOUR <= end && at < now + 24 * HOUR; at += HOUR) add(at);
  return options;
}

const EVENING = 18, NIGHT = [22, 7] as const;

/** In the evening: whether heating the water in the coming night is worth asking for. Prices decide, the weather only explains. */
export function boostQuestion(options: BoostOption[], now: number, weather: WeatherHour[]): BoostQuestion | null {
  if (localHour(now) < EVENING) return null;
  const morning = nextLocalHour(now, NIGHT[1]);
  const night = options.filter((o) => o.at > now && o.at < morning && (localHour(o.at) >= NIGHT[0] || localHour(o.at) < NIGHT[1]) && o.starts);
  if (!night.length) return null;
  const best = night.reduce((a, b) => (b.gain > a.gain + 0.005 ? b : a));
  if (best.gain < WORTH_A_TIP) return null;
  return { id: `${best.at}-${best.aim}`, at: best.at, aim: best.aim, gain: best.gain, why: why(weather.filter((w) => w.start >= morning - HOUR && w.start < morning + 4 * HOUR)) };
}

/** What makes power dear in the morning, as far as the weather tells. Only when at least two of them are true. */
function why(hours: WeatherHour[]): string {
  if (!hours.length) return '';
  const mean = (of: (w: WeatherHour) => number) => hours.reduce((sum, w) => sum + of(w), 0) / hours.length;
  const words = [mean((w) => w.temperature) < COLD && 'koud', hours.every((w) => w.cover != null) && mean((w) => w.cover!) > 0.8 && 'bewolkt', mean((w) => w.wind) < 10 && 'windstil'].filter((w) => w !== false);
  return words.length > 1 ? `Morgenochtend wordt het ${list(words)}.` : '';
}
