import { describe, expect, it } from 'vitest';
import { moonPhase } from '../shared/moon.ts';

const DAY = 86_400_000;

describe('phase of the moon', () => {
  // an eclipse of the sun is always at new moon, one of the moon always at full moon
  it.each([[Date.UTC(2024, 3, 8, 18, 17)], [Date.UTC(2026, 7, 12, 17, 46)], [Date.UTC(2027, 7, 2, 10, 7)]])('is new during a solar eclipse', (ms) => {
    expect(moonPhase(ms).lit).toBeLessThan(0.002);
    expect(moonPhase(ms - DAY).growing).toBe(false);
    expect(moonPhase(ms + DAY).growing).toBe(true);
  });
  it.each([[Date.UTC(2025, 2, 14, 6, 59)], [Date.UTC(2025, 8, 7, 18, 12)], [Date.UTC(2026, 2, 3, 11, 34)]])('is full during a lunar eclipse', (ms) => {
    expect(moonPhase(ms).lit).toBeGreaterThan(0.998);
    expect(moonPhase(ms - DAY).growing).toBe(true);
    expect(moonPhase(ms + DAY).growing).toBe(false);
  });
  it('is half lit about a week after new moon', () => {
    expect(moonPhase(Date.UTC(2026, 7, 12, 17, 46) + 7.4 * DAY).lit).toBeCloseTo(0.5, 0);
  });
});
