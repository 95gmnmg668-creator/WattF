import { at, clock, euro, moment } from './format.ts';
import { heavyGusts, isIce, isSnow, rainOf, windOf } from './outside.ts';
import { runCost, WORTH_A_TIP, type Forecast } from './plan.ts';
import { HOUR, localDate, localHour, ofTheDay, startOfDay } from './time.ts';
import type { Load, PriceSlot, WeatherHour } from './types.ts';

/** Every tip about the weather, each of which can be switched off. */
export const SKY_TIPS = ['laundry', 'sun', 'cold', 'windows', 'frost', 'leave', 'nice', 'jacket'] as const;
export type SkyKind = (typeof SKY_TIPS)[number];
/** `urgent`: goes before every tip that saves money. */
export interface SkyTip { id: SkyKind; urgent: boolean; title: string; text: string }

/** The same thing in other words, so that nobody stops reading it. Each says what to do. */
const WORDS = {
  laundry: ['Hang je was buiten.', 'De waslijn wacht op je.', 'Je was wil naar buiten.', 'Laat de droger uit, hang je was buiten.'],
  soon: ['Je was kan straks naar buiten.', 'Straks aan de lijn met je was.', 'Houd de waslijn vast vrij.'],
  sun: ['Bewaar de was tot morgen.', 'Morgen wast de zon mee.', 'Laat de wasmand nog een dag staan.'],
  cold: ['Morgen wordt het kouder.', 'Leg voor morgen een trui klaar.', 'Houd de warmte vanavond binnen.'],
  windows: ['Doe je ramen dicht.', 'Zijn alle ramen dicht?', 'Loop even langs je ramen.'],
  frost: ['Vannacht gaat het flink vriezen.', 'Denk aan je buitenkraan.', 'Er komt vannacht vorst aan.'],
  slow: ['Vertrek wat eerder.', 'Neem wat extra tijd voor onderweg.', 'Reken op een langere reis.'],
  rain: ['Neem iets mee tegen de regen.', 'Vergeet je jas niet.', 'Paraplu mee?']
} as const;

type Run = Pick<Load, 'kwh' | 'hours'>;

/** What a full washing line has to lose, in mm of water from an open surface. Own estimate, on the safe side: docs/weer.md. */
const LINE = 1;

/**
 * Water that evaporates in this hour in mm, after Penman, in the form of Shuttleworth (1993) for open water. The wind in a
 * garden is taken as half of the forecast, which is for an open field at ten metres.
 */
export function evaporation({ temperature: t, humidity, wind, radiation }: WeatherHour): number | null {
  if (humidity == null) return null;
  const full = 0.6108 * Math.exp((17.27 * t) / (t + 237.3)), slope = (4098 * full) / (t + 237.3) ** 2, gamma = 0.066;
  // part of the sunlight is reflected or lost again as heat
  const sun = (0.6 * radiation * 0.0036) / 2.45, air = (6.43 * (1 + 0.536 * (wind / 3.6 / 2)) * full * (1 - Math.min(100, humidity) / 100)) / 2.45 / 24;
  return (slope * sun + gamma * air) / (slope + gamma);
}

const hangs = (w: WeatherHour) => w.isDay && rainOf(w) == null && (w.rain ?? 0) < 0.1 && !isSnow(w) && !isIce(w) && w.code !== 45 && w.code !== 48 && w.temperature > 0 && windOf(w) == null && !heavyGusts(w);

/** When laundry that is hung out at `from` is dry, and until when it can hang. null when it will not dry before rain, wind or dark. */
export function drying(weather: WeatherHour[], from: number): { ready: number; until: number; dark: boolean } | null {
  let lost = 0, ready: number | null = null, time = from;
  for (const [i, w] of weather.entries()) {
    if (w.start + HOUR <= from) continue;
    if (w.start > time) break;
    if (!hangs(w)) return ready == null ? null : { ready, until: w.start, dark: !w.isDay };
    // sunlight is given as the mean of the hour before
    const rate = evaporation({ ...w, radiation: Math.min(w.radiation, weather[i + 1]?.radiation ?? 0) });
    if (rate == null) return null;
    const part = (w.start + HOUR - time) / HOUR;
    if (ready == null && lost + rate * part >= LINE) ready = time + ((LINE - lost) / rate) * HOUR;
    lost += rate * part;
    time = w.start + HOUR;
  }
  // the forecast ends here, so nobody knows how long it stays dry
  return null;
}

const quarter = (ms: number) => Math.ceil(ms / (HOUR / 4)) * (HOUR / 4);

/** Laundry can hang outside instead of going into the dryer. `end` is when the washing machine is done, an estimate unless `sure`. */
export function laundryTip(wash: { end: number; sure: boolean }, dryer: Run, now: number, weather: WeatherHour[], prices: PriceSlot[], forecast: Forecast): SkyTip | null {
  const from = Math.max(now, wash.end), dry = drying(weather, from), saving = runCost(dryer, from, prices, forecast);
  if (!dry || saving == null || saving < WORTH_A_TIP) return null;
  const done = now >= wash.end, probably = wash.sure ? '' : 'waarschijnlijk ';
  return {
    id: 'laundry', urgent: false, title: ofTheDay(done ? WORDS.laundry : WORDS.soon, now),
    text: `${done ? `De wasmachine is ${probably}klaar.` : `De wasmachine is ${probably}rond ${clock(quarter(wash.end))} klaar.`} De was is naar schatting rond ${clock(quarter(dry.ready))} droog en kan tot ${dry.dark ? 'het donker is' : clock(dry.until)} buiten hangen. Zonder droger scheelt dat ongeveer ${euro(saving)}.`
  };
}

/** W/m² from which panels give well over half of what they can. */
const BRIGHT = 350;

/** Tomorrow's sun makes the laundry cheaper than now. Only once tomorrow's prices are known. */
export function sunTip(runs: Run[], now: number, weather: WeatherHour[], prices: PriceSlot[], forecast: Forecast): SkyTip | null {
  const hour = localHour(now), tomorrow = startOfDay(now, 1), end = startOfDay(now, 2), known = prices.filter((p) => p.known);
  if (!runs.length || hour < 13 || hour >= 23) return null;
  const spells: { start: number; end: number }[] = [];
  for (const w of weather) if (w.start >= tomorrow && w.start < end && w.radiation >= BRIGHT) {
    const last = spells.at(-1);
    if (last?.end === w.start) last.end += HOUR; else spells.push({ start: w.start, end: w.start + HOUR });
  }
  const spell = spells.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
  if (!spell || spell.end - spell.start < 2 * HOUR) return null;
  // one after the other
  const cost = (start: number) => {
    let sum = 0, time = start;
    for (const run of runs) { const c = runCost(run, time, known, forecast); if (c == null) return null; sum += c; time += run.hours * HOUR; }
    return sum;
  };
  const costNow = cost(now), later: number[] = [];
  for (let t = spell.start; t < spell.end; t += HOUR) { const c = cost(t); if (c != null) later.push(c); }
  if (costNow == null || !later.length || costNow - Math.min(...later) < WORTH_A_TIP) return null;
  return {
    id: 'sun', urgent: false, title: ofTheDay(WORDS.sun, now),
    text: `Morgen is er veel zon tussen ${Math.round(localHour(spell.start))} en ${Math.round(localHour(spell.end))} uur. ${runs.length > 1 ? 'Wassen en drogen' : 'Wassen'} is dan naar schatting ${euro(costNow - Math.min(...later))} goedkoper dan nu.`
  };
}

/** Tomorrow is clearly colder than today, so heating costs more. `heating` gives kW by outside temperature. */
export function coldTip(heating: (outside: number) => number, now: number, weather: WeatherHour[], prices: PriceSlot[]): SkyTip | null {
  const day = (from: number, to: number) => weather.filter((w) => w.start >= from && w.start < to), mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  const midnight = startOfDay(now, 1), today = day(startOfDay(now), midnight), next = day(midnight, startOfDay(now, 2)), paid = prices.filter((p) => p.start >= midnight);
  if (localHour(now) < 12 || today.length < 20 || next.length < 20 || !paid.length) return null;
  const warm = mean(today.map((w) => w.temperature)), cold = mean(next.map((w) => w.temperature)), drop = Math.round(warm - cold);
  if (drop < 3 || cold > 8) return null;
  const kwh = 24 * (mean(next.map((w) => heating(w.temperature))) - mean(today.map((w) => heating(w.temperature)))), extra = kwh * mean(paid.map((p) => p.buy));
  if (extra < WORTH_A_TIP) return null;
  return {
    id: 'cold', urgent: false, title: ofTheDay(WORDS.cold, now),
    text: `Morgen is het gemiddeld ${drop} graden kouder. Verwarmen kost dan in een gemiddeld huis naar schatting ${euro(extra)} meer. Houd vanavond de deuren dicht.`
  };
}

/** From when something matters that comes in through a window, or takes along what stands outside. */
const SOON = 3 * HOUR;

export function windowsTip(now: number, weather: WeatherHour[]): SkyTip | null {
  const ahead = weather.filter((w) => w.start + HOUR > now && w.start < now + SOON);
  const blows = (w: WeatherHour) => windOf(w) === 'storm' || windOf(w) === 'gale' || heavyGusts(w), pours = (w: WeatherHour) => w.code >= 95 || rainOf(w) === 'heavy';
  const first = ahead.find((w) => blows(w) || pours(w));
  if (!first) return null;
  const wind = ahead.some(blows), leaves = [10, 11, 12].includes(Number(localDate(now).slice(5, 7))) && ahead.some((w) => rainOf(w) === 'heavy'), what = ahead.some((w) => w.code >= 95) ? 'onweer' : wind ? 'veel wind' : 'harde regen';
  const when = first.start <= now ? `Er is nu kans op ${what}.` : `${at(first.start, now).replace(/^./, (c) => c.toUpperCase())} wordt ${what} verwacht.`;
  return { id: 'windows', urgent: true, title: ofTheDay(WORDS.windows, now), text: `${when}${wind ? ' Staat er iets los buiten, zet het dan vast.' : leaves ? ' Ligt er blad in je dakgoot of putje? Haal het vast weg.' : ''}` };
}

/** From here an outdoor tap may freeze. Own choice: docs/weer.md. */
const FREEZES = -3;

/** The first night of a cold spell, for what has to be done only once. */
export function frostTip(now: number, weather: WeatherHour[]): SkyTip | null {
  const hour = localHour(now), midnight = startOfDay(now), lowest = (from: number, to: number) => Math.min(...weather.filter((w) => w.start >= from && w.start < to).map((w) => w.temperature));
  const last = lowest(midnight - 6 * HOUR, midnight + 9 * HOUR), next = lowest(now, startOfDay(now, 1) + 9 * HOUR);
  if (hour < 12 || !Number.isFinite(next) || next > FREEZES || last <= FREEZES) return null;
  return { id: 'frost', urgent: false, title: ofTheDay(WORDS.frost, now), text: `Het wordt naar verwachting −${Math.round(-next)} graden. Heb je een kraan buiten? Sluit hem af en laat hem leeglopen.` };
}

/** Weather on the way to an appointment. */
export function leaveTip(start: number | undefined, now: number, weather: WeatherHour[]): SkyTip | null {
  if (start == null || start <= now) return null;
  // on the way there, so mostly in the hour before
  const way = weather.filter((w) => w.start + HOUR > Math.max(now, start - HOUR) && w.start < start);
  const slow = way.some(isIce) ? 'ijzel' : way.some((w) => windOf(w) === 'storm') ? 'storm' : way.some(isSnow) ? 'sneeuw' : way.some((w) => w.sight != null && w.sight < 200) ? 'dichte mist' : way.some((w) => rainOf(w) === 'heavy') ? 'harde regen' : null;
  if (slow) return { id: 'leave', urgent: true, title: ofTheDay(WORDS.slow, now), text: `Onderweg naar je afspraak van ${moment(start, now)} wordt ${slow} verwacht.` };
  return way.some((w) => rainOf(w) === 'rain') ? { id: 'leave', urgent: false, title: ofTheDay(WORDS.rain, now), text: `Onderweg naar je afspraak van ${moment(start, now)} wordt regen verwacht.` } : null;
}
