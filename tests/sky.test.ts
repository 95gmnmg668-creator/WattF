import { describe, expect, it } from 'vitest';
import { HOUR } from '../shared/time.ts';
import type { State } from '../shared/types.ts';
import { lookOutside, momentAt } from '../web/src/Sky.tsx';
import { at, weather } from './helpers.ts';

/** A clear winter day: light from 9 to 17. */
const hours = weather(at(0), 72, (i) => ({ code: 0, isDay: i % 24 >= 9 && i % 24 < 17 }));
const live = (hour: number) => {
  const now = at(hour);
  return momentAt({ now, weather: hours.find((w) => now >= w.start && now < w.start + HOUR), outlook: hours.filter((w) => w.start > now - HOUR && w.start < now + 24 * HOUR) } as State, null);
};

describe('sun and moon as time passes', () => {
  it('lets the sun sink minute by minute until it is gone', () => {
    const day = Array.from({ length: 5 * 60 }, (_, i) => live(12 + i / 60).sun);
    expect(day.every((s, i) => i === 0 || s > day[i - 1]!)).toBe(true);
    expect(day.at(-1)).toBeGreaterThan(0.98);
    expect(live(17.1).sun).toBeGreaterThan(1);
    expect([12, 16, 17.1].map((h) => lookOutside(live(h)))).toEqual(['clear', 'low', 'night']);
  });
  it('lets the moon rise when the sun is gone and set when it returns', () => {
    expect(live(16.9).moon).toBeLessThanOrEqual(-0.98);
    const night = Array.from({ length: 15 }, (_, i) => live(17.5 + i).moon);
    expect(night.every((m, i) => i === 0 || m > night[i - 1]!)).toBe(true);
    expect(night[0]).toBeLessThan(-0.9);
    expect(night.at(-1)).toBeGreaterThan(0.75);
    expect(live(33).moon).toBeGreaterThan(0.9);
  });
});
