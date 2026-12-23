import { describe, expect, it } from 'vitest';
import { remarkOf } from '../shared/remarks.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { WeatherHour } from '../shared/types.ts';

/** Monday 14 June 2027. */
const monday = startOfDay(Date.UTC(2027, 5, 14, 12)), at = (day: number, hour: number) => monday + (day * 24 + hour) * HOUR;
const sky = (patch: (day: number, hour: number) => Partial<WeatherHour> = () => ({})): WeatherHour[] =>
  Array.from({ length: 7 * 24 }, (_, i) => ({ start: monday + i * HOUR, temperature: 25, radiation: 600, wind: 12, code: 1, isDay: true, ...patch(Math.floor(i / 24), i % 24) }));

it('looks at the day of the week', () => {
  expect(remarkOf(at(1, 10), sky())).toMatchObject({ id: 'work', text: 'Het wordt vandaag 25 graden, met veel zon.' });
  expect(remarkOf(at(3, 10), sky())?.id).toBe('weekend');
  expect(remarkOf(at(4, 10), sky((d) => ({ temperature: d === 5 ? 27 : 24 })))).toMatchObject({ id: 'weekend', text: 'Het blijft droog en zonnig, met zaterdag 27 en zondag 24 graden.' });
  expect(remarkOf(at(4, 10), sky((d) => (d === 6 ? { code: 61, rain: 1 } : {})))?.id).toBe('work');
  expect(remarkOf(at(5, 10), sky())?.id).toBe('beach');
});

it('keeps quiet on an ordinary day, or too late', () => {
  for (const patch of [{ temperature: 20 }, { temperature: 36 }, { wind: 35 }, { code: 3 }, { code: 61, rain: 1 }]) expect(remarkOf(at(5, 10), sky((_, h) => (h === 14 ? patch : {})))).toBeNull();
  expect(remarkOf(at(5, 6), sky())).toBeNull();
  expect(remarkOf(at(5, 16.5), sky())).toBeNull();
});

it('says something else the next day, and the same all day', () => {
  const titles = [0, 1, 2].map((d) => remarkOf(at(d, 10), sky())!.title);
  expect(new Set(titles).size).toBe(3);
  expect(remarkOf(at(0, 14), sky())!.title).toBe(titles[0]);
  expect(remarkOf(at(5, 10), sky())!.title).not.toBe(remarkOf(at(6, 10), sky())!.title);
});

describe('autumn and winter', () => {
  /** Ten days around noon on the given day, the same weather all the time unless told otherwise. */
  const around = (month: number, date: number, patch: Partial<WeatherHour>, hour = 13) => {
    const midnight = startOfDay(Date.UTC(2027, month - 1, date, 12)), base = { temperature: 6, radiation: 50, wind: 12, code: 3, isDay: true };
    return remarkOf(midnight + hour * HOUR, Array.from({ length: 240 }, (_, i) => ({ start: midnight + (i - 120) * HOUR, ...base, ...patch })));
  };
  it('has something to say about each kind of weather', () => {
    expect(around(1, 12, { code: 73, temperature: 1 })?.id).toBe('snow');
    expect(around(1, 12, { temperature: -5 })?.id).toBe('skate');
    expect(around(1, 12, { temperature: -5 })?.text).toContain('vrijgegeven');
    expect(around(1, 12, { code: 0, temperature: 2 })).toMatchObject({ id: 'crisp', text: 'Het wordt 2 graden, droog en met veel zon.' });
    expect(around(10, 12, { wind: 35 })?.id).toBe('kite');
    expect(around(11, 12, { code: 45 })?.id).toBe('fog');
    expect(around(12, 24, {})?.id).toBe('light');
    expect(around(11, 12, {})).toBeNull();
    expect(around(6, 12, { wind: 35 })).toBeNull();
  });
  it('mentions a grey day only one day in three, and goes through every text', () => {
    const month = Array.from({ length: 30 }, (_, i) => around(11, i + 1, { code: 61, rain: 1 })?.title).filter(Boolean);
    expect(month).toHaveLength(10);
    expect(new Set(month).size).toBe(5);
  });
  it('knows when the clock changes', () => {
    expect(around(10, 30, {})?.text).toContain('uur terug');
    expect(around(3, 27, {})?.text).toContain('uur vooruit');
    expect(around(10, 31, {})).toBeNull();
  });
});
