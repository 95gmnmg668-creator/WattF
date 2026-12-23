import { expect, it } from 'vitest';
import { niceDay } from '../shared/nice.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { WeatherHour } from '../shared/types.ts';

/** Monday 14 June 2027. */
const monday = startOfDay(Date.UTC(2027, 5, 14, 12)), at = (day: number, hour: number) => monday + (day * 24 + hour) * HOUR;
const sky = (patch: (day: number, hour: number) => Partial<WeatherHour> = () => ({})): WeatherHour[] =>
  Array.from({ length: 7 * 24 }, (_, i) => ({ start: monday + i * HOUR, temperature: 25, radiation: 600, wind: 12, code: 1, isDay: true, ...patch(Math.floor(i / 24), i % 24) }));

it('looks at the day of the week', () => {
  expect(niceDay(at(1, 10), sky())).toMatchObject({ id: 'work', text: 'Het wordt vandaag 25 graden, met veel zon.' });
  expect(niceDay(at(3, 10), sky())?.id).toBe('weekend');
  expect(niceDay(at(4, 10), sky((d) => ({ temperature: d === 5 ? 27 : 24 })))).toMatchObject({ id: 'weekend', text: 'Het blijft droog en zonnig, met zaterdag 27 en zondag 24 graden.' });
  expect(niceDay(at(4, 10), sky((d) => (d === 6 ? { code: 61, rain: 1 } : {})))?.id).toBe('work');
  expect(niceDay(at(5, 10), sky())?.id).toBe('beach');
});

it('keeps quiet when it is not that nice, or too late', () => {
  for (const patch of [{ temperature: 20 }, { temperature: 36 }, { wind: 35 }, { code: 3 }, { code: 61, rain: 1 }]) expect(niceDay(at(5, 10), sky((_, h) => (h === 14 ? patch : {})))).toBeNull();
  expect(niceDay(at(5, 6), sky())).toBeNull();
  expect(niceDay(at(5, 16.5), sky())).toBeNull();
});

it('says something else the next day, and the same all day', () => {
  const titles = [0, 1, 2].map((d) => niceDay(at(d, 10), sky())!.title);
  expect(new Set(titles).size).toBe(3);
  expect(niceDay(at(0, 14), sky())!.title).toBe(titles[0]);
  expect(niceDay(at(5, 10), sky())!.title).not.toBe(niceDay(at(6, 10), sky())!.title);
});
