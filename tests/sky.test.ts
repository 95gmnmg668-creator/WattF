import { describe, expect, it } from 'vitest';
import { HOUR } from '../shared/time.ts';
import type { State } from '../shared/types.ts';
import { coverOf, lookOutside, momentAt, moonlight, starlight, sunlight } from '../web/src/Sky.tsx';
import { coverFrom, letSunThrough } from '../server/sources/weather.ts';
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

describe('how much of the sky is covered', () => {
  const look = (code: number, cover?: number) => {
    const w = { ...hours[12]!, code, ...(cover != null && { cover }) };
    return [coverOf(w), lookOutside({ ...live(12), weather: w })];
  };
  it('tells light, half and heavy cloud apart', () => {
    expect([0.1, 0.3, 0.6, 0.95].map((c) => look(3, c))).toEqual([[0.1, 'clear'], [0.3, 'clear'], [0.6, 'partly'], [0.95, 'cloudy']]);
  });
  it('shows no stars by day, in fog or on a cloudy night', () => {
    const stars = (hour: number, code: number, cover: number) => starlight({ ...live(hour), weather: { ...live(hour).weather!, code, cover } });
    expect([stars(22, 3, 1), stars(22, 3, 0.9), stars(22, 45, 0), stars(12, 0, 0)]).toEqual([0, 0, 0, 0]);
    expect(stars(22, 0, 0)).toBe(1);
    expect(stars(22, 2, 0.7)).toBeCloseTo(0.5);
  });
  it('falls back on the weather code', () => {
    expect([0, 1, 2, 3].map((code) => look(code))).toEqual([[0, 'clear'], [0.25, 'clear'], [0.6, 'partly'], [1, 'cloudy']]);
  });
  it('never shows rain from an open sky', () => {
    expect(look(61, 0.1)).toEqual([0.75, 'rain']);
  });
  it('counts high, thin cloud for less and leaves unknown cover out', () => {
    expect(coverFrom(0, 0, 100)).toBeCloseTo(0.4);
    expect(coverFrom(50, 50, 0)).toBeCloseTo(0.75);
    expect(coverFrom(100, 0, 0)).toBe(1);
    expect(coverFrom(null, 0, 0)).toBeUndefined();
  });
  it('keeps the place of the sun in sight all day, with less of it under more cloud', () => {
    const sun = (code: number, cover?: number, hour = 12) => sunlight({ ...live(hour), weather: { ...live(hour).weather!, code, ...(cover != null && { cover }) } });
    const discs = [sun(0, 0), sun(3, 0.7), sun(3, 0.9), sun(3, 1), sun(61, 1)].map((s) => s.disc);
    expect(discs[0]).toBe(1);
    expect(discs.every((d, i) => d > 0 && (i === 0 || d < discs[i - 1]!))).toBe(true);
    for (const code of [0, 3, 45, 61, 73]) expect(sun(code, 1).glow).toBeGreaterThan(0.5);
    for (const code of [0, 3, 45, 61, 73]) expect(sun(code, 1, 22)).toEqual({ disc: 0, glow: 0 });
  });
  it('lets the moon shine through the clouds at night, without stars', () => {
    const night = (code: number, cover: number, hour = 22) => ({ ...live(hour), weather: { ...live(hour).weather!, code, cover } });
    expect(moonlight(night(0, 0))).toEqual({ disc: 1, glow: 1 });
    for (const code of [3, 45, 61, 73]) {
      expect(moonlight(night(code, 1)).glow).toBeGreaterThan(0.5);
      expect(moonlight(night(code, 1)).disc).toBeLessThan(0.5);
      expect(starlight(night(code, 1))).toBe(0);
      expect(moonlight(night(code, 1, 12))).toEqual({ disc: 0, glow: 0 });
    }
  });
  it('counts a covered sky for less when the sun shines through it', () => {
    // a noon in December at 52 degrees north: about 240 W/m2 under a clear sky
    const noon = Date.UTC(2026, 11, 23, 11), place = { lat: 52.1, lon: 5.2 };
    const cover = (radiation: number) => letSunThrough([0, 1].map((i) => ({ start: noon + i * HOUR, temperature: 5, radiation, wind: 10, code: 3, cover: 1, isDay: true })), place)[0]!.cover!;
    expect(cover(20)).toBe(1);
    expect(cover(150)).toBeGreaterThan(0.5);
    expect(cover(150)).toBeLessThan(0.85);
    expect(cover(400)).toBe(0);
    // at night there is nothing to compare
    expect(letSunThrough([0, 1].map((i) => ({ start: noon + (12 + i) * HOUR, temperature: 5, radiation: 0, wind: 10, code: 3, cover: 0.9, isDay: false })), place)[0]!.cover).toBe(0.9);
  });
});
