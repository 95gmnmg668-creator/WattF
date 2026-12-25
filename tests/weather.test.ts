import { describe, expect, it } from 'vitest';
import type { WeatherHour } from '../shared/types.ts';
import { weatherIn } from '../web/src/hour.ts';

const word = (hour: Partial<WeatherHour>) => weatherIn({ start: 0, temperature: 9, radiation: 0, wind: 10, code: 0, cover: 0, isDay: true, ...hour }).word;

describe('the weather in a word', () => {
  it('tells day from night', () => {
    expect(word({})).toBe('zonnig');
    expect(word({ isDay: false })).toBe('helder');
  });
  it('follows the clouds', () => {
    expect(word({ cover: 0.5 })).toBe('half bewolkt');
    expect(word({ cover: 1 })).toBe('bewolkt');
  });
  it('puts what falls from the sky before the clouds', () => {
    expect(word({ code: 45, cover: 1 })).toBe('mist');
    expect(word({ code: 51, rain: 0.2, cover: 1 })).toBe('motregen');
    expect(word({ code: 61, rain: 1, cover: 1 })).toBe('regen');
    expect(word({ code: 65, rain: 6, cover: 1 })).toBe('harde regen');
    expect(word({ code: 73, rain: 1, temperature: -1, cover: 1 })).toBe('sneeuw');
    expect(word({ code: 66, rain: 1, temperature: -1, cover: 1 })).toBe('ijzel');
    expect(word({ code: 95, rain: 6, cover: 1 })).toBe('onweer');
  });
});
