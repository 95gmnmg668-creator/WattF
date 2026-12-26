import { describe, expect, it } from 'vitest';
import { contrast, daylight, daylightColors, READABLE } from '../web/src/daylight.ts';
import type { Moment } from '../web/src/Sky.tsx';

const at = (sun: number, code = 0, cover = 0, isDay = true) => ({ now: 0, date: '', moon: null, low: false, sun, weather: { code, cover, isDay, wind: 5, temperature: 10, radiation: 100, rain: 0, start: 0 } }) as unknown as Moment;
const KINDS: [string, number, number][] = [['clear', 0, 0], ['partly', 2, 0.5], ['cloudy', 3, 1], ['fog', 45, 1], ['rain', 61, 1], ['snow', 73, 1]];

describe('daylight', () => {
  it('is most around noon and fades towards sunset', () => {
    const all = [0, 0.3, 0.6, 0.8, 1].map((sun) => daylight(at(sun)));
    expect(all[0]).toBe(1);
    expect(all.at(-1)).toBeCloseTo(0);
    expect([...all].sort((a, b) => b - a)).toEqual(all);
    expect(daylight(at(0, 0, 0, false))).toBe(0);
  });

  it.each(KINDS)('makes %s weather clearly lighter at noon than at sunset and at night', (_, code, cover) => {
    const [noon, dusk, night] = [at(0, code, cover), at(1, code, cover), at(0, code, cover, false)].map((m) => contrast(daylightColors(m)['--sky']));
    expect(noon!).toBeLessThan(dusk! * 0.75);
    expect(night!).toBeGreaterThanOrEqual(dusk!);
  });

  it.each(KINDS)('keeps white words readable in %s weather at every hour', (_, code, cover) => {
    for (let sun = -1; sun <= 1; sun += 0.05) for (const low of [false, true]) {
      const c = daylightColors({ ...at(sun, code, cover), low });
      // the round buttons lie on the ground and are see-through: 30% of rgb(214 228 250)
      const button = '#' + [214, 228, 250].map((v, i) => Math.round(v * 0.3 + parseInt(c['--ground'].slice(1 + 2 * i, 3 + 2 * i), 16) * 0.7).toString(16).padStart(2, '0')).join('');
      expect(contrast(button), `button ${sun.toFixed(2)}`).toBeGreaterThanOrEqual(READABLE);
      for (const name of ['--sky', '--cloud', '--near-cloud', '--ground'] as const) expect(contrast(c[name]), `${name} ${sun.toFixed(2)}`).toBeGreaterThanOrEqual(READABLE);
    }
  });
});
