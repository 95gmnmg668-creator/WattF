import { expect, test } from 'vitest';
import { dearestOf } from '../shared/bands.ts';
import { HOUR, startOfDay } from '../shared/time.ts';

const day = startOfDay(Date.UTC(2026, 0, 15, 12));
const prices = (list: number[], from = day) => list.map((buy, i) => ({ start: from + i * HOUR, buy }));
const hours = (found: Set<number>) => [...found].map((start) => (start - day) / HOUR);

test('marks the upper quarter of an ordinary day', () => {
  expect(hours(dearestOf(prices([0.14, 0.2, 0.22, 0.26, 0.27, 0.25, 0.16])))).toEqual([3, 4, 5]);
});

test('marks only the real peak when one hour stands out', () => {
  expect(hours(dearestOf(prices([0.2, 0.45, 1.1, 0.5, 0.2])))).toEqual([2]);
});

test('marks nothing on a flat day or without prices', () => {
  expect(dearestOf(prices([0.2, 0.22, 0.24])).size).toBe(0);
  expect(dearestOf([]).size).toBe(0);
});

test('compares each day with itself', () => {
  expect(hours(dearestOf([...prices([0.1, 0.2]), ...prices([0.5, 0.9], day + 24 * HOUR)]))).toEqual([1, 25]);
});
