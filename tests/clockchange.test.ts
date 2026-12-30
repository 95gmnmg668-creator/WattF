import { expect, it } from 'vitest';
import { clockChangeOf } from '../shared/clockchange.ts';
import { HOUR, startOfDay } from '../shared/time.ts';

const on = (month: number, date: number, hour = 13) => clockChangeOf(startOfDay(Date.UTC(2027, month - 1, date, 12)) + hour * HOUR);

it('tells the day before that the clock changes', () => {
  expect(on(10, 30)).toContain('uur terug');
  expect(on(3, 27)).toContain('uur vooruit');
});

it('keeps quiet on every other day, and too early or too late', () => {
  for (const [month, date] of [[10, 29], [10, 31], [3, 26], [3, 28], [6, 12], [12, 23]] as const) expect(on(month, date)).toBeNull();
  expect(on(10, 30, 7)).toBeNull();
  expect(on(10, 30, 21)).toBeNull();
});
