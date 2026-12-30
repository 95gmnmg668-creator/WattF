import { expect, test } from 'vitest';
import { restingPlace } from '../web/src/useRest.ts';

test('the amount on a black screen moves every minute and visits the whole screen', () => {
  const places = Array.from({ length: 1440 }, (_, i) => restingPlace(Date.UTC(2026, 11, 30) + i * 60_000));
  const cells = new Map<string, number>();
  places.forEach(({ x, y }, i) => {
    const next = places[i + 1];
    if (next) expect(Math.hypot(next.x - x, next.y - y)).toBeGreaterThan(0.2);
    const cell = `${Math.floor(x * 6)} ${Math.floor(y * 6)}`;
    cells.set(cell, (cells.get(cell) ?? 0) + 1);
  });
  expect(cells.size).toBe(36);
  // 40 minutes of a day would be the exact share of each
  expect(Math.max(...cells.values())).toBeLessThan(60);
});
