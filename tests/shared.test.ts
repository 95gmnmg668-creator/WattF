import { describe, expect, it } from 'vitest';
import { bandOf } from '../shared/bands.ts';
import { estimatePrices } from '../shared/estimate.ts';
import { clock, euro, list, moment, watts } from '../shared/format.ts';
import { applyContract } from '../shared/tariff.ts';
import { HOUR, localDate, localHour, nextLocalHour, startOfDay } from '../shared/time.ts';
import { at, market, MIDNIGHT, settings, weather } from './helpers.ts';

describe('time in Amsterdam', () => {
  it('finds midnight in winter and summer', () => {
    expect(startOfDay(Date.UTC(2026, 11, 22, 1))).toBe(Date.UTC(2026, 11, 21, 23));
    expect(startOfDay(Date.UTC(2026, 6, 1, 12))).toBe(Date.UTC(2026, 5, 30, 22));
  });
  it('knows days of 23 and 25 hours', () => {
    const spring = Date.UTC(2027, 2, 28, 12), autumn = Date.UTC(2027, 9, 31, 12);
    expect((startOfDay(spring, 1) - startOfDay(spring)) / HOUR).toBe(23);
    expect((startOfDay(autumn, 1) - startOfDay(autumn)) / HOUR).toBe(25);
  });
  it('crosses months and years', () => {
    expect(localDate(startOfDay(Date.UTC(2026, 11, 31, 12), 1))).toBe('2027-01-01');
  });
  it('tells the same time as the system, also around the change of the clock', () => {
    const system = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const told = (ms: number) => { const h = localHour(ms), s = Math.round(h * 3600), two = (n: number) => String(n).padStart(2, '0'); return `${localDate(ms)}, ${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };
    for (const day of [Date.UTC(2027, 2, 27, 22), Date.UTC(2027, 9, 30, 22), Date.UTC(2026, 11, 31, 20)]) for (let ms = day; ms < day + 8 * HOUR; ms += 433_777) expect(told(ms)).toBe(system.format(ms));
  });
  it('finds the next time the clock shows an hour', () => {
    expect(localHour(nextLocalHour(at(6.5), 7))).toBe(7);
    expect(nextLocalHour(at(7.2), 7)).toBe(at(31));
  });
});

describe('text', () => {
  it('writes amounts and moments the Dutch way', () => {
    expect([euro(1.5), euro(-0.29), euro(-0.001)]).toEqual(['€1,50', '−€0,29', '€0,00']);
    expect([clock(at(17.5)), clock(at(9) - 10)]).toEqual(['17:30', '09:00']);
    expect([moment(at(18), at(9)), moment(at(24), at(18)), moment(at(34), at(18)), moment(at(4), at(1))]).toEqual(['18:00', 'vannacht 00:00', 'morgen 10:00', '04:00']);
    expect([list(['a']), list(['a', 'b', 'c'])]).toEqual(['a', 'a, b en c']);
    expect([watts(965), watts(1540)]).toEqual(['965 W', '1,5 kW']);
  });
});

describe('contract', () => {
  const december = { start: Date.UTC(2026, 11, 22, 17), end: Date.UTC(2026, 11, 22, 18), market: 0.2623, known: true };
  it('gives the all-in price that ANWB Energie itself shows', () => {
    // 22 December 2026, 18:00: ANWB showed 39 cents
    expect(Math.round(applyContract(december, settings()).buy * 100)).toBe(39);
  });
  it('nets power fed back until 2027 and pays the market price after that', () => {
    expect(applyContract(december, settings()).sell).toBeCloseTo(0.2623 + 0.11085);
    expect(applyContract({ ...december, start: at(18), end: at(19) }, settings()).sell).toBeCloseTo(0.2623);
  });
  it('counts new year in Dutch time', () => {
    expect(applyContract({ ...december, start: Date.UTC(2026, 11, 31, 23) }, settings()).sell).toBeCloseTo(0.2623);
  });
  it('uses fixed amounts for a fixed contract', () => {
    expect(applyContract({ ...december, start: at(1) }, settings({ contract: 'fixed', fixedBuy: 0.3, fixedSell: 0.05 }))).toMatchObject({ buy: 0.3, sell: 0.05, known: true });
  });
});

it('puts a price in the same band on every day', () => {
  expect([0.39, 0.4, 0.55, 0.8, 1.18, -0.1].map((p) => bandOf(p).name)).toEqual(['laag', 'klein', 'duur', 'zeer-duur', 'zeer-duur', 'laag']);
});

describe('price estimate', () => {
  const from = MIDNIGHT + 24 * HOUR, start = MIDNIGHT - 5 * 24 * HOUR;
  const windy = (i: number) => Math.floor(i / 24) % 2 === 0;
  const past = market(start, 144, (i) => (windy(i) ? 0.1 : 0.5));
  const sky = (tomorrow: number) => weather(start, 168, (i) => ({ wind: i >= 144 ? tomorrow : windy(i) ? 40 : 5 }));
  it('follows days with similar weather', () => {
    expect(estimatePrices(from, from + HOUR, past, sky(5))[0]!.market).toBeCloseTo(0.5, 1);
    expect(estimatePrices(from, from + HOUR, past, sky(40))[0]!.market).toBeCloseTo(0.1, 1);
  });
  it('is always marked as an estimate and works without weather', () => {
    const guess = estimatePrices(from, from + 24 * HOUR, past, []);
    expect(guess).toHaveLength(24);
    expect(guess.every((g) => !g.known && g.market > 0.1 && g.market < 0.5)).toBe(true);
    expect(estimatePrices(from, from + HOUR, [], [])).toEqual([]);
  });
});
