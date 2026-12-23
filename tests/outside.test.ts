import { describe, expect, it } from 'vitest';
import { codeOf } from '../server/sources/weather.ts';
import { dayOf } from '../shared/format.ts';
import { weatherNotes } from '../shared/outside.ts';
import type { WeatherHour } from '../shared/types.ts';
import { at, weather } from './helpers.ts';

/** What the screen says at two in the afternoon. */
const notes = (patch: (hour: number) => Partial<WeatherHour>, now = 14.25) => weatherNotes(weather(at(Math.floor(now)), 24, (i) => patch(Math.floor(now) + i)), at(now)).map((n) => n.text);
const wet = (from: number, to: number, rain = 1) => (h: number) => (h >= from && h < to ? { rain, code: 61 } : { rain: 0 });

describe('weather to know about', () => {
  it('stays silent when there is nothing to say', () => {
    expect(notes(() => ({ rain: 0, gusts: 40, sight: 9000 }))).toEqual([]);
    expect(notes(wet(17, 18, 0.1))).toEqual([]);
    expect(notes(() => ({}))).toEqual([]);
  });
  it('says when it starts to rain, and when it stops', () => {
    expect(notes(wet(17, 20))).toEqual(['Regen vanaf 17:00']);
    expect(notes(wet(25, 28))).toEqual(['Regen vannacht vanaf 01:00']);
    expect(notes(wet(12, 17))).toEqual(['Regen tot 17:00']);
    expect(notes((h) => (h < 18 && h !== 15 ? { rain: 1 } : { rain: 0 }))).toEqual(['Regen tot 18:00']);
    expect(notes(wet(0, 99))).toEqual(['Regen de komende uren']);
    // too far away to plan for today
    expect(notes(wet(30, 33))).toEqual([]);
  });
  it('puts bad weather first, and rain with it when that adds something', () => {
    const storm = (h: number) => ({ ...wet(16, 24)(h), gusts: h >= 20 && h < 23 ? 82 : 40 });
    expect(notes(storm)).toEqual(['Zware windstoten verwacht vanaf 20:00', 'Regen vanaf 16:00']);
    expect(notes(storm, 21)).toEqual(['Zware windstoten tot 23:00', 'Regen tot vannacht 00:00']);
    expect(notes((h) => (h === 18 ? { code: 95, rain: 6 } : { rain: 0 }))).toEqual(['Onweer verwacht vanaf 18:00']);
    expect(notes((h) => (h === 18 ? { code: 66, rain: 1 } : { rain: 0 }))).toEqual(['IJzel verwacht vanaf 18:00']);
    expect(notes((h) => (h >= 32 ? { code: 73, rain: 1 } : { rain: 0 }))).toEqual(['Sneeuw verwacht morgen vanaf 08:00']);
    expect(notes((h) => ({ sight: h >= 18 ? 100 : 5000 }))).toEqual(['Dichte mist verwacht vanaf 18:00']);
  });
  it('tells kinds of rain and wind apart', () => {
    const rain = (patch: Partial<WeatherHour>) => notes((h) => (h >= 18 ? patch : { rain: 0 }));
    expect(rain({ code: 53, rain: 0.3 })).toEqual(['Motregen vanaf 18:00']);
    expect(rain({ code: 61, rain: 1 })).toEqual(['Regen vanaf 18:00']);
    expect(rain({ code: 65, rain: 8 })).toEqual(['Harde regen verwacht vanaf 18:00']);
    expect(rain({ code: 45, rain: 0 })).toEqual(['Mist vanaf 18:00']);
    expect([49, 50, 62, 75].map((wind) => rain({ wind, rain: 0 })[0])).toEqual([undefined, 'Harde wind verwacht vanaf 18:00', 'Stormachtige wind verwacht vanaf 18:00', 'Storm verwacht vanaf 18:00']);
    // drizzle that turns into rain is rain
    expect(notes((h) => ({ code: h < 20 ? 51 : 63, rain: h >= 17 && h < 22 ? 0.6 : 0 }))).toEqual(['Regen vanaf 17:00']);
  });
  it('counts rain for the hour in which it falls', () => {
    expect([codeOf(3, 61), codeOf(61, 2), codeOf(61, 63), codeOf(45, 45), codeOf(61, null)]).toEqual([61, 3, 63, 45, 3]);
  });
  it('writes the date the way people here do', () => {
    expect(dayOf(Date.UTC(2026, 11, 23, 12))).toBe('wo 23 dec');
    expect(dayOf(Date.UTC(2026, 11, 23, 23, 30))).toBe('do 24 dec');
  });
});
