import { describe, expect, it } from 'vitest';
import { remarkOf } from '../shared/remarks.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { WeatherHour } from '../shared/types.ts';

/** Monday 14 June 2027. */
const monday = startOfDay(Date.UTC(2027, 5, 14, 12)), at = (day: number, hour: number) => monday + (day * 24 + hour) * HOUR;
const sky = (patch: (day: number, hour: number) => Partial<WeatherHour> = () => ({})): WeatherHour[] =>
  Array.from({ length: 7 * 24 }, (_, i) => ({ start: monday + i * HOUR, temperature: 25, radiation: 600, wind: 12, code: 1, isDay: true, ...patch(Math.floor(i / 24), i % 24) }));

it('looks at the day of the week, and is there one day in three unless the whole weekend is lovely', () => {
  expect([0, 1, 2, 3, 4, 5, 6].map((d) => remarkOf(at(d, 10), sky())?.id ?? null)).toEqual([null, null, 'work', 'weekend', 'weekend', 'beach', null]);
  expect(remarkOf(at(4, 10), sky((d) => (d === 6 ? { code: 61, rain: 1 } : {})))).toBeNull();
});

it('keeps quiet on an ordinary day, or too late', () => {
  for (const patch of [{ temperature: 20 }, { temperature: 36 }, { wind: 35 }, { code: 3 }, { code: 61, rain: 1 }]) expect(remarkOf(at(5, 10), sky((_, h) => (h === 14 ? patch : {})))).toBeNull();
  expect(remarkOf(at(5, 6), sky())).toBeNull();
  expect(remarkOf(at(5, 16.5), sky())).toBeNull();
});

it('says something else every time, and the same all day', () => {
  expect(remarkOf(at(3, 10), sky())!.title).not.toBe(remarkOf(at(4, 10), sky())!.title);
  expect(remarkOf(at(3, 14), sky())!.title).toBe(remarkOf(at(3, 10), sky())!.title);
});

describe('autumn and winter', () => {
  /** Ten days around noon on the given day, the same weather all the time unless told otherwise. */
  const around = (month: number, date: number, patch: Partial<WeatherHour>, hour = 13) => {
    const midnight = startOfDay(Date.UTC(2027, month - 1, date, 12)), base = { temperature: 6, radiation: 50, wind: 12, code: 3, isDay: true };
    return remarkOf(midnight + hour * HOUR, Array.from({ length: 240 }, (_, i) => ({ start: midnight + (i - 120) * HOUR, ...base, ...patch })));
  };
  /** The first remark in three days of the same weather. */
  const soon = (month: number, date: number, patch: Partial<WeatherHour>) => [0, 1, 2].map((d) => around(month, date + d, patch)).find((r) => r != null);
  it('has something to say about each kind of weather', () => {
    expect(around(1, 12, { code: 73, temperature: 1 })?.id).toBe('snow');
    expect(soon(1, 12, { temperature: -5 })).toMatchObject({ id: 'skate', text: expect.stringContaining('vrijgegeven') });
    expect(soon(1, 12, { code: 0, temperature: 2 })?.id).toBe('crisp');
    expect(soon(10, 12, { wind: 35 })?.id).toBe('kite');
    expect(soon(11, 12, { code: 45 })?.id).toBe('fog');
    expect(soon(11, 12, { code: 61, rain: 1 })?.id).toBe('grey');
    expect(soon(12, 23, {})?.id).toBe('light');
    expect(soon(11, 12, {})).toBeUndefined();
    expect(soon(6, 12, { wind: 35 })).toBeUndefined();
  });
  it('is there one day in three, and goes through every text', () => {
    for (const [patch, texts] of [[{ code: 61, rain: 1 }, 5], [{ temperature: -5 }, 3]] as const) {
      const month = Array.from({ length: 30 }, (_, i) => around(11, i + 1, patch)?.title).filter(Boolean);
      expect(month).toHaveLength(10);
      expect(new Set(month).size).toBe(texts);
    }
  });
  it('knows when the clock changes', () => {
    expect(around(10, 30, {})?.text).toContain('uur terug');
    expect(around(3, 27, {})?.text).toContain('uur vooruit');
    expect(around(10, 31, {})).toBeNull();
  });
});
