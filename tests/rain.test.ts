import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseConfig } from '../server/config.ts';
import type { Sources } from '../server/engine.ts';
import { startWattf } from '../server/setup.ts';
import { readRain } from '../server/sources/rain.ts';
import { thunderFrom } from '../server/sources/weather.ts';
import { weatherNotes } from '../shared/outside.ts';
import { rainNow, STEP, umbrella } from '../shared/rain.ts';
import type { RainStep, WeatherHour } from '../shared/types.ts';
import { at, weather } from './helpers.ts';

const MINUTE = 60_000, NOW = at(14);
/** Two hours, with the given rain from so many minutes to so many minutes from now. */
const steps = (...spells: [from: number, to: number, mm: number][]): RainStep[] =>
  Array.from({ length: 24 }, (_, i) => ({ start: NOW + i * STEP, mm: spells.find(([from, to]) => i * 5 >= from && i * 5 < to)?.[2] ?? 0 }));
const say = (rain: RainStep[], patch: (hour: number) => Partial<WeatherHour> = () => ({ rain: 0 }), now = NOW) => weatherNotes(weather(at(14), 24, (i) => patch(14 + i)), now, rain).map((n) => n.text);
const answer = (first: string, values: number[]) => {
  const [h, m] = first.split(':').map(Number) as [number, number];
  return values.map((v, i) => { const t = (h * 60 + m + i * 5) % 1440; return `${String(v).padStart(3, '0')}|${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; }).join('\r\n');
};

describe('the answer of Buienradar', () => {
  const zeros = Array<number>(24).fill(0);
  it('turns values into millimetres per hour', () => {
    const rain = readRain(answer('14:05', [0, 77, 109, 141, ...zeros.slice(4)]), NOW + 4 * MINUTE + 20_000);
    expect(rain.slice(0, 4).map((s) => Number(s.mm.toFixed(2)))).toEqual([0, 0.1, 1, 10]);
    expect([rain[0]!.start, rain[1]!.start, rain.length]).toEqual([NOW + 5 * MINUTE, NOW + 10 * MINUTE, 24]);
  });
  it('knows the day around midnight', () => {
    expect(readRain(answer('00:00', zeros), at(24) - 2 * MINUTE)[0]!.start).toBe(at(24));
    expect(readRain(answer('23:55', zeros), at(24) + 3 * MINUTE)[0]!.start).toBe(at(24) - 5 * MINUTE);
  });
  it('runs on when the clock changes', () => {
    // 28 March 2027, 01:55 is followed by 03:00
    const now = Date.UTC(2027, 2, 28, 0, 55), text = answer('01:55', zeros).replace(/\|02:/g, '|03:');
    expect(readRain(text, now)[1]!.start).toBe(now + 5 * MINUTE);
  });
  it('refuses what it does not understand', () => {
    expect(() => readRain('', NOW)).toThrow('onverwacht');
    expect(() => readRain('<html>'.repeat(20), NOW)).toThrow('onverwacht');
    expect(() => readRain(answer('09:00', zeros), NOW)).toThrow('verouderd');
  });
});

describe('rain per five minutes', () => {
  it('says when it starts and stops', () => {
    expect(say(steps([10, 35, 1]))).toEqual(['Regen over 10 minuten, tot 14:35']);
    expect(say(steps([0, 20, 1]))).toEqual(['Regen tot 14:20']);
    expect(say(steps([5, 20, 0.3]))).toEqual(['Lichte regen over 5 minuten, tot 14:20']);
    expect(say(steps([5, 20, 12]))).toEqual(['Harde regen over 5 minuten, tot 14:20']);
    expect(say(steps([90, 100, 1]))).toEqual(['Regen vanaf 15:30, tot 15:40']);
    expect(say(steps([5, 20, 1]), undefined, NOW + 4 * MINUTE)).toEqual(['Regen over een paar minuten, tot 14:20']);
  });
  it('goes on through a short break, and skips a few drops', () => {
    expect(say(steps([10, 20, 1], [30, 40, 1]))).toEqual(['Regen over 10 minuten, tot 14:40']);
    expect(say(steps([10, 20, 1], [40, 50, 1]))).toEqual(['Regen over 10 minuten, tot 14:20']);
    expect(say(steps([10, 15, 0.2]))).toEqual([]);
  });
  it('takes the hours for what comes after two hours', () => {
    expect(say(steps([0, 120, 1]), (h) => (h < 18 ? { rain: 1, code: 61 } : { rain: 0 }))).toEqual(['Regen tot 18:00']);
    expect(say(steps([0, 120, 1]))).toEqual(['Regen de komende uren']);
    expect(say(steps(), (h) => (h >= 18 && h < 20 ? { rain: 1, code: 61 } : { rain: 0 }))).toEqual(['Regen vanaf 18:00']);
  });
  it('knows better than the hours whether it rains now', () => {
    expect(say(steps(), (h) => (h < 16 ? { rain: 6, code: 65 } : { rain: 0 }))).toEqual([]);
    // thunder stays, it is not in the radar
    expect(say(steps([10, 35, 1]), (h) => (h === 15 ? { rain: 1, code: 95 } : { rain: 0 }))).toEqual(['Onweer verwacht vanaf 15:00', 'Regen over 10 minuten, tot 14:35']);
    expect(say(steps([10, 35, 1]), () => ({ rain: 1, code: 73 }))).toEqual(['Sneeuw de komende uren']);
  });
  it('shows in the drawing what falls now', () => {
    const [dry, wet] = weather(at(14), 2, (i) => (i ? { code: 61, rain: 2 } : { code: 2, rain: 0 })) as [WeatherHour, WeatherHour];
    expect(rainNow(wet, steps([10, 20, 1]), NOW)).toMatchObject({ code: 3, rain: 0 });
    expect(rainNow(dry, steps([0, 20, 1]), NOW)).toMatchObject({ code: 61, rain: 1 });
    expect(rainNow(dry, steps([0, 20, 20]), NOW)).toMatchObject({ code: 65, rain: 20 });
    expect(rainNow({ ...dry, code: 95 }, steps(), NOW).code).toBe(95);
  });
});

describe('thunder and rain in WattF', () => {
  let stop: (() => Promise<void>) | undefined;
  afterEach(async () => { await stop?.(); stop = undefined; });
  const open = async (extra: Partial<Sources>) => {
    const clock = { now: NOW };
    const running = await startWattf({
      dir: mkdtempSync(join(tmpdir(), 'wattf-')), only: parseConfig({ devices: [] }), clock: () => clock.now,
      sources: { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => weather(at(0), 72, () => ({ rain: 0 })), ...extra }
    });
    stop = running.stop;
    return { ...running, clock };
  };

  it('counts thunder for the hour in which it falls', () => {
    expect(thunderFrom([0, 3600, 7200, 10800], [3, 95, null, 96])).toEqual([0, 7200_000]);
  });
  it('warns for thunder that only the second model knows', async () => {
    const { engine } = await open({ thunder: async () => [at(16)] });
    expect(engine.state().outside).toMatchObject([{ kind: 'thunder', severe: true, text: 'Onweer verwacht vanaf 16:00' }]);
    expect(engine.state().sky).toMatchObject([{ id: 'windows', text: expect.stringContaining('onweer') }]);
  });
  it('keeps the weather when thunder cannot be fetched, and says so', async () => {
    const { engine } = await open({ thunder: async () => { throw new Error('gaf status 503'); } });
    expect(engine.state().weather).not.toBeNull();
    expect(engine.state().sources.find((s) => s.id === 'weather')).toMatchObject({ ok: true, detail: expect.stringContaining('Onweer is nu niet') });
  });
  it('asks for rain every five minutes, and drops an old answer', async () => {
    let asked = 0;
    const { engine, clock } = await open({ rain: async () => { if (asked++) throw new Error('geen antwoord'); return steps([10, 35, 1]); } });
    expect(engine.state()).toMatchObject({ outside: [{ text: 'Regen over 10 minuten, tot 14:35' }], rain: { length: 24 } });
    clock.now += 4 * MINUTE;
    await engine.refresh();
    expect(asked).toBe(1);
    clock.now += MINUTE;
    await engine.refresh();
    expect([asked, engine.state().outside[0]!.text]).toEqual([2, 'Regen over 5 minuten, tot 14:35']);
    clock.now += 20 * MINUTE;
    expect(engine.state()).toMatchObject({ rain: null, outside: [] });
  });
  it('forgets the rain of another town', async () => {
    const { engine } = await open({ rain: async (place) => { if (place.lat === 53.22) throw new Error('geen antwoord'); return steps([10, 35, 1]); } });
    engine.settings.update({ place: 'Groningen' });
    await engine.refresh();
    expect(engine.state().rain).toBeNull();
  });
  it('has no row for rain without a source', async () => {
    const { engine } = await open({});
    expect(engine.state().sources.map((s) => s.id)).toEqual(['prices', 'weather']);
  });
});

describe('the umbrella', () => {
  const hours = (patch: (hour: number) => Partial<WeatherHour> = () => ({ rain: 0 })) => weather(at(14), 24, (i) => patch(14 + i));
  const pours = (hour: number, more: Partial<WeatherHour> = {}) => hours((h) => (h === hour ? { rain: 2, code: 61, ...more } : { rain: 0 }));
  it('comes out for hard rain now or within two hours', () => {
    expect(umbrella(hours(), steps([0, 10, 6]), NOW)).toBe('open');
    expect(umbrella(hours(), steps([110, 120, 6]), NOW)).toBe('open');
    expect(umbrella(hours(), steps([0, 120, 4]), NOW)).toBeNull();
    // over by now
    expect(umbrella(hours(), steps([0, 10, 6]), NOW + 10 * MINUTE)).toBeNull();
  });
  it('goes by the hour when the five minutes are not known', () => {
    expect(umbrella(pours(15), null, NOW)).toBe('open');
    expect(umbrella(pours(16), null, NOW)).toBeNull();
    expect(umbrella(pours(15, { rain: 1.9 }), null, NOW)).toBeNull();
    // the five minutes know better
    expect(umbrella(pours(15), steps(), NOW)).toBeNull();
  });
  it('stays in when it snows', () => {
    expect(umbrella(pours(14, { code: 73 }), null, NOW)).toBeNull();
    expect(umbrella(hours(() => ({ code: 73 })), steps([0, 30, 6]), NOW)).toBeNull();
  });
  it('turns inside out when it blows hard in the same hour', () => {
    expect(umbrella(pours(15, { gusts: 60 }), null, NOW)).toBe('blown');
    expect(umbrella(pours(15, { gusts: 59 }), null, NOW)).toBe('open');
    expect(umbrella(hours((h) => ({ rain: 0, gusts: h === 15 ? 80 : 20 })), steps([0, 30, 6]), NOW)).toBe('open');
    expect(umbrella(hours((h) => ({ rain: 0, gusts: h === 15 ? 80 : 20 })), steps([70, 90, 6]), NOW)).toBe('blown');
  });
});
