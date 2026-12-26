import { expect, test } from 'vitest';
import { dayOut, feels, jacketFor, jacketLines, jacketOf, MOST_SHIFT, told, type Feel, type Wearer } from '../shared/jacket.ts';
import { STEP } from '../shared/rain.ts';
import type { WeatherHour } from '../shared/types.ts';
import { answer } from '../shared/voice/answer.ts';
import { understand } from '../shared/voice/understand.ts';
import type { State } from '../shared/types.ts';
import { at, MIDNIGHT, settings, weather } from './helpers.ts';

const somebody: Wearer = { name: 'Robin', shift: 0, settled: 0, told: null };
/** Without wind it feels as warm as it is. */
const day = (temperature: (hour: number) => number, patch: (hour: number) => Partial<WeatherHour> = () => ({})) => weather(MIDNIGHT, 48, (i) => ({ temperature: temperature(i % 24), wind: 0, rain: 0, ...patch(i) }));
const title = (hours: WeatherHour[], shift = 0, from = 8) => jacketFor(hours, null, dayOut(at(from)), shift)?.title;

test('wind makes it feel colder, never warmer', () => {
  // from the table of the KNMI: 0 degrees at 20 km/h feels like -5
  expect(Math.round(feels({ temperature: 0, wind: 20 }))).toBe(-5);
  expect(feels({ temperature: 10, wind: 3 })).toBe(10);
  for (const temperature of [12, 18, 25, 32]) for (const wind of [5, 20, 60]) expect(feels({ temperature, wind })).toBeLessThanOrEqual(temperature);
});

test('counts the whole day, also the way back', () => {
  expect(title(day(() => 20))).toBe('Geen jas nodig');
  expect(title(day(() => 10))).toBe('Jas aan');
  expect(title(day(() => 2))).toBe('Warme jas aan');
  expect(title(day((h) => (h < 12 ? 9 : 19)))).toBe('Jas aan, vanaf 12:00 kan hij uit');
  expect(title(day((h) => (h >= 12 && h < 19 ? 19 : 9)))).toBe('Jas aan, van 12:00 tot 19:00 kan hij uit');
  expect(title(day((h) => (h < 19 ? 19 : 9)))).toBe('Jas mee, nodig vanaf 19:00');
});

test('does not take it off for a short or hardly milder spell', () => {
  expect(title(day((h) => (h === 13 || h === 14 ? 20 : 10)))).toBe('Jas aan');
  expect(title(day((h) => (h >= 12 && h < 18 ? 15.4 : 14)))).toBe('Jas aan');
  expect(title(day(() => 15.4))).toBe('Geen jas nodig');
});

test('knows rain and snow', () => {
  const rain = (from: number) => (h: number) => (h >= from && h < 17 ? { rain: 1, code: 61 } : {});
  expect(title(day(() => 20, rain(15)))).toBe('Regenjas mee, nodig vanaf 15:00');
  expect(title(day(() => 10, rain(15)))).toBe('Regenjas aan');
  expect(title(day(() => 2, rain(15)))).toBe('Warme jas aan');
  expect(jacketFor(day(() => 2, rain(15)), null, dayOut(at(8)))!.text).toBe('Het voelt als 2°. Regen vanaf 15:00.');
  expect(jacketFor(day(() => 0, () => ({ rain: 1, code: 73 })), null, dayOut(at(8.5)))!.text).toBe('Het voelt als 0°. Er valt nu sneeuw.');
  // a shower that only the five minutes know, and one that they take away
  const steps = (mm: number) => Array.from({ length: 24 }, (_, i) => ({ start: at(8) + i * STEP, mm }));
  expect(jacketFor(day(() => 20), steps(2), dayOut(at(8)))!.title).toMatch(/^Regenjas aan, vanaf 10:00/);
  expect(jacketFor(day(() => 20, (h) => (h === 8 ? { rain: 1, code: 61 } : {})), steps(0), dayOut(at(8)))!.title).toBe('Geen jas nodig');
});

test('looks at tomorrow late in the evening', () => {
  const hours = weather(MIDNIGHT, 48, (i) => ({ temperature: i < 24 ? 20 : 10, wind: 0, rain: 0 }));
  expect(jacketOf(hours, null, at(21.5), [], false)).toMatchObject({ tomorrow: false, people: [{ title: 'Geen jas nodig' }] });
  expect(jacketOf(hours, null, at(22), [], false)).toMatchObject({ tomorrow: true, people: [{ title: 'Jas aan' }] });
  expect(jacketOf([], null, at(8), [], false)).toBeNull();
});

test('stands on the first screen in the morning only', () => {
  const show = (hour: number, off = false) => jacketOf(day(() => 10), null, at(hour), [], off)!.show;
  expect([5.9, 6, 10.9, 11].map((h) => show(h))).toEqual([false, true, true, false]);
  expect(show(8, true)).toBe(false);
});

test('moves the advice of one person after a tap', () => {
  const hours = day(() => 16), cold = told(somebody, 'cold', at(18));
  expect([title(hours), title(hours, cold.shift)]).toEqual(['Geen jas nodig', 'Jas aan']);
  // the same tap takes it back, the other one replaces it, and the next day counts on top
  expect(told(cold, 'cold', at(19))).toEqual(somebody);
  expect(told(cold, 'warm', at(19)).shift).toBe(-2);
  expect(told(cold, 'cold', at(42)).shift).toBe(4);
  let w: Wearer = somebody;
  for (let i = 0; i < 10; i++) w = told(w, 'cold', at(24 * i));
  expect(w.shift).toBe(MOST_SHIFT);
});

test('every time it was fine makes the next tap move it less', () => {
  const days = (...feels: Feel[]) => feels.reduce((w, feel, i) => told(w, feel, at(24 * i)), somebody);
  expect(days('fine').shift).toBe(0);
  expect([days('cold'), days('fine', 'cold'), days('fine', 'fine', 'cold'), days('fine', 'fine', 'fine', 'fine', 'fine', 'cold')].map((w) => w.shift)).toEqual([2, 1.5, 1, 0.5]);
  // someone who goes on complaining is heard better every time
  expect(days('fine', 'fine', 'cold', 'cold', 'cold').shift).toBe(1 + 1.5 + 2);
  // changing one's mind on the same day leaves nothing behind
  const fine = told(somebody, 'fine', at(18));
  expect(told(fine, 'fine', at(19))).toEqual(somebody);
  expect(told(fine, 'cold', at(19))).toMatchObject({ shift: 2, settled: 0 });
});

test('people with the same advice share a line', () => {
  expect(jacketLines([{ name: 'Robin', title: 'Jas aan' }, { name: 'Sam', title: 'Jas aan' }])).toEqual(['Jas aan']);
  expect(jacketLines([{ name: 'Robin', title: 'Jas aan' }, { name: 'Sam', title: 'Geen jas nodig' }, { name: 'Kim', title: 'Geen jas nodig' }])).toEqual(['Sam en Kim: geen jas nodig', 'Robin: jas aan']);
  expect(jacketLines(['a', 'b', 'c', 'd'].map((x) => ({ name: x, title: x })))).toHaveLength(1);
});

test('answers the question', () => {
  for (const s of ['Moet ik een jas aan?', 'Heb ik vandaag een jas nodig?', 'Zou ik een jas aandoen of niet?', 'Wat moet ik aantrekken?', 'Is een regenjas nodig?']) expect(understand(s).intent, s).toBe('jacket');
  expect(understand('Heb ik morgen een jas nodig?')).toEqual({ intent: 'jacket', day: 'tomorrow' });
  expect(understand('Moet ik zaterdag een jas aan?')).toMatchObject({ intent: 'unsure', reason: 'far' });
  const hours = weather(MIDNIGHT, 48, (i) => ({ temperature: i < 12 ? 9 : 19, wind: 0, rain: 0 })), state = { now: at(8), rain: null, devices: [], settings: settings() } as unknown as State;
  expect(answer('Moet ik een jas aan?', state, hours, false)).toMatchObject({ say: 'Jas aan, vanaf twaalf uur kan hij uit.', why: 'Het voelt als 9 graden om acht uur en 19 graden om twaalf uur.' });
  expect(answer('Heb ik morgen een jas nodig?', state, hours, false).say).toBe('Morgen. Geen jas nodig.');
});
