import { capital, clock, list } from './format.ts';
import { isSnow, rainOf } from './outside.ts';
import { LIGHT, STEP, withoutRain } from './rain.ts';
import { HOUR, localDate, localHour, startOfDay } from './time.ts';
import type { RainStep, WeatherHour } from './types.ts';

/** Someone who gets advice of their own. An empty name stands for everybody, as long as nobody entered one. */
export interface Wearer {
  name: string;
  /** Degrees by which it feels colder to them than to others, negative when it feels warmer. */
  shift: number;
  /** How well the advice fits by now: each step makes the next tap move it less. */
  settled: number;
  /** What they last said and how it was before that, so that they can take it back on the same day. */
  told: { date: string; feel: Feel; before: { shift: number; settled: number } } | null;
}
export type Feel = 'cold' | 'fine' | 'warm';
/** `title` is short enough for the first screen, `text` says how it feels. */
export interface JacketAdvice { title: string; text: string }
export interface Jacket { /** The advice is about tomorrow. */ tomorrow: boolean; /** Whether it stands on the first screen by itself. */ show: boolean; people: (JacketAdvice & { name: string })[] }

/** From these degrees down, as it feels, someone wants a jacket or a warm one. Own choices: docs/weer.md. */
const COOL = 15, COLD = 5;
/** Taking it off is worth it from this many hours, and when it gets at least this much warmer than the limit. */
const OFF_HOURS = 3, CLEARLY = 1;
/** Hours in which people go out, and those in which the advice stands on the first screen. */
const FROM = 6, UNTIL = 23, LATE = 22, SHOW_UNTIL = 11;
/** One tap makes this difference, and all taps together no more than the second. */
export const TAP = 2, MOST_SHIFT = 8, SETTLES = 0.5, MOST_SETTLED = 3, MOST_WEARERS = 6;

/** Wind chill as the KNMI calculates it. Officially only for cold weather; above that it joins the plain temperature. */
export function feels({ temperature: t, wind }: Pick<WeatherHour, 'temperature' | 'wind'>): number {
  if (wind < 4.8) return t;
  const v = wind ** 0.16;
  return Math.min(t, 13.12 + 0.6215 * t - 11.37 * v + 0.3965 * t * v);
}

const isWet = (w: WeatherHour, steps: RainStep[]) => isSnow(w) || (rainOf(w) != null && (w.rain ?? 1) >= 0.2) || steps.some((s) => s.mm >= LIGHT && s.start + STEP > w.start && s.start < w.start + HOUR);
const degrees = (n: number) => `${Math.round(n) || 0}°`.replace('-', '−');

/** The part of the day that is left to go out in, or tomorrow once this day is over. */
export function dayOut(now: number, tomorrow = false): { from: number; to: number; tomorrow: boolean } {
  const next = tomorrow || localHour(now) >= LATE, midnight = startOfDay(now, next ? 1 : 0);
  return { from: Math.max(now, midnight + FROM * HOUR), to: midnight + UNTIL * HOUR, tomorrow: next };
}

/** Whether to wear a jacket, also for the way back. null without a forecast. */
export function jacketFor(weather: WeatherHour[], steps: RainStep[] | null, { from, to }: { from: number; to: number }, shift = 0, time: (ms: number) => string = clock, say = degrees): JacketAdvice | null {
  const ahead = weather.filter((w) => w.start + HOUR > from && w.start < to), hours = steps?.length ? withoutRain(ahead, steps) : ahead;
  if (!hours.length) return null;
  const felt = hours.map((w) => feels(w) - shift), wet = hours.map((w) => isWet(w, steps ?? [])), need = hours.map((_, i) => felt[i]! < COOL || wet[i]!);
  // a short mild spell is not worth taking it off for
  if (need.includes(true)) for (let i = 0; i < need.length;) {
    let end = i;
    while (end < need.length && !need[end]) end++;
    if (end > i && (end - i < OFF_HOURS || Math.max(...felt.slice(i, end)) < COOL + CLEARLY)) need.fill(true, i, end);
    i = Math.max(end, i + 1);
  }
  const firstOff = need.indexOf(false), firstOn = need.indexOf(true), at = (i: number) => time(hours[i]!.start), rain = wet.indexOf(true);
  const warm = felt.some((f) => f < COLD), what = warm ? 'warme jas' : rain >= 0 && !isSnow(hours[rain]!) ? 'regenjas' : 'jas';
  const back = firstOff < 0 ? -1 : need.indexOf(true, firstOff);
  const title = firstOn < 0 ? 'geen jas nodig' : firstOff < 0 ? `${what} aan` : firstOn > 0 ? `${what} mee, nodig vanaf ${at(firstOn)}`
    : back < 0 ? `${what} aan, vanaf ${at(firstOff)} kan hij uit` : `${what} aan, van ${at(firstOff)} tot ${at(back)} kan hij uit`;
  // told as it feels to most people, because that is the number other forecasts show too
  const plain = hours.map(feels), low = plain.indexOf(Math.min(...plain)), high = plain.indexOf(Math.max(...plain)), [a, b] = low < high ? [low, high] : [high, low];
  const same = Math.round(plain[a]!) === Math.round(plain[b]!), drops = rain >= 0 && isSnow(hours[rain]!) ? 'sneeuw' : 'regen';
  const falls = rain < 0 ? '' : hours[rain]!.start < from ? ` Er valt nu ${drops}.` : ` ${capital(drops)} vanaf ${at(rain)}.`;
  return { title: capital(title), text: `Het voelt als ${same ? `${say(plain[a]!)}` : `${say(plain[a]!)} om ${at(a)} en ${say(plain[b]!)} om ${at(b)}`}.${falls}` };
}

export const everybody = (wearers: Wearer[]): Wearer[] => (wearers.length ? wearers : [{ name: '', shift: 0, settled: 0, told: null }]);

export function jacketOf(weather: WeatherHour[], steps: RainStep[] | null, now: number, wearers: Wearer[], off: boolean): Jacket | null {
  const day = dayOut(now), hour = localHour(now);
  const people = everybody(wearers).flatMap(({ name, shift }) => { const a = jacketFor(weather, steps, day, shift); return a ? [{ name, ...a }] : []; });
  return people.length ? { tomorrow: day.tomorrow, show: !off && hour >= FROM && hour < SHOW_UNTIL, people } : null;
}

/** As few lines as possible: people with the same advice share one. */
export function jacketLines(people: { name: string; title: string }[]): string[] {
  const same = new Map<string, string[]>();
  for (const { name, title } of people) same.set(title, [...(same.get(title) ?? []), name]);
  if (same.size === 1) return [...same.keys()];
  if (same.size > 3) return ['Jas: vandaag voor iedereen anders'];
  return [...same].sort((a, b) => b[1].length - a[1].length).map(([title, names]) => `${list(names)}: ${title.charAt(0).toLowerCase()}${title.slice(1)}`);
}

/**
 * Someone was too cold, too warm, or fine. Every time it was fine the advice is more settled, so that a later tap moves
 * it less. A complaint loosens it again. The same tap again takes it back, and another one on the same day replaces it.
 */
export function told(w: Wearer, feel: Feel, now: number): Wearer {
  const date = localDate(now), today = w.told?.date === date ? w.told : null, { shift, settled } = today?.before ?? w, before = { shift, settled };
  if (today?.feel === feel) return { ...w, ...before, told: null };
  const step = TAP - settled * SETTLES;
  const next = feel === 'fine' ? { shift, settled: Math.min(MOST_SETTLED, settled + 1) }
    : { shift: Math.max(-MOST_SHIFT, Math.min(MOST_SHIFT, shift + (feel === 'cold' ? step : -step))), settled: Math.max(0, settled - 1) };
  return { ...w, ...next, told: { date, feel, before } };
}
