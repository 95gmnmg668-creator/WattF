import { expect, test } from 'vitest';
import { distancesAt } from '../web/src/space/space.ts';

test('distances follow the real sky', () => {
  // opposition of Mars on 19 February 2027, at 0.678 times the distance to the sun
  const at = distancesAt(Date.parse('2027-02-19T12:00Z'));
  expect(at.Mars / 1e6).toBeGreaterThan(100);
  expect(at.Mars / 1e6).toBeLessThan(103);
  expect(at.Earth / 1e6).toBeCloseTo(147.9, 0);
  expect(at.Moon).toBeGreaterThan(356_000);
  expect(at.Moon).toBeLessThan(407_000);
});
