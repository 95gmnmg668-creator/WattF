import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseAirco, parseHome, parseTank } from '../server/adapters/onecta.ts';
import { startWattf } from '../server/setup.ts';
import { Usage } from '../server/usage.ts';
import { compareOf, recapOf, type DeviceDay, type Passed, type RecapInput } from '../shared/recap.ts';
import type { Match } from '../shared/recognise.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { Device, Report } from '../shared/types.ts';
import { MIDNIGHT } from './helpers.ts';

const MINUTE = 60_000, QUARTER = HOUR / 4, NEXT = MIDNIGHT + 24 * HOUR, NOW = NEXT + 9 * HOUR;
const folder = () => mkdtempSync(join(tmpdir(), 'wattf-usage-'));
const sum = (d: DeviceDay | undefined) => [...(d?.kwh.values() ?? [])].reduce((a, b) => a + b, 0);

describe('looking back at a day', () => {
  const passed = (patch: (i: number) => Partial<Passed> = () => ({})) => Array.from({ length: 96 }, (_, i): Passed => ({ start: MIDNIGHT + i * QUARTER, imported: 0.25, exported: 0, sun: null, gap: false, ...patch(i) }));
  /** 20 cents, and 40 in the evening. */
  const price = (at: number) => { const start = Math.floor(at / HOUR) * HOUR, buy = at >= MIDNIGHT + 17 * HOUR && at < MIDNIGHT + 21 * HOUR ? 0.4 : 0.2; return { start, end: start + HOUR, market: 0, buy, sell: 0.05, known: true }; };
  const device = (patch: Partial<DeviceDay>, from = 0, hours = 1, kwh = 1): DeviceDay => ({ id: 'x', kind: 'other', name: 'Iets', hours: null, runs: null, least: false, kwh: new Map(Array.from({ length: hours * 4 }, (_, i) => [MIDNIGHT + from * HOUR + i * QUARTER, kwh / hours / 4])), ...patch });
  const look = (patch: Partial<RecapInput> = {}) => recapOf({ now: NOW, from: MIDNIGHT, passed: passed(), price, devices: [], advice: [], loads: [], ...patch });
  const dryer = device({ id: 'dryer', kind: 'dryer', name: 'Droger', runs: 2 }, 17, 4, 3.6);

  it('adds up to what passed the meter', () => {
    const r = look({ devices: [dryer, device({ id: 'tv', kind: 'tv', name: 'Tv', hours: 3 }, 20, 3, 0.3)] })!;
    expect(r.total).toBeCloseTo(20 * 0.2 + 4 * 0.4);
    expect(r.rows.map((x) => x.name)).toEqual(['Droger', 'Tv']);
    expect(r.rows.reduce((n, x) => n + x.cost, r.rest!.cost)).toBeCloseTo(r.total);
    expect(r).toMatchObject({ date: '2027-01-13', title: 'De droger had het druk.', text: 'Twee beurten, samen ± €1,44, vooral in dure uren.', measured: true, sun: null });
  });
  it('says nothing when part of the day or a price is missing', () => {
    expect(look({ passed: passed().slice(4) })).toBeNull();
    expect(look({ price: (at) => (at < MIDNIGHT + HOUR ? undefined : price(at)) })).toBeNull();
  });
  it('calls the amount an estimate after a long interruption', () => {
    expect(look({ passed: passed((i) => ({ gap: i < 20 })) })!.measured).toBe(false);
  });
  it('gives a tip only when today is cheaper, and only for today', () => {
    const loads = [{ id: 'dryer', kwh: 1.8 }], tip = (costBest: number, bestAt: number | null = NEXT + 13 * HOUR) => look({ devices: [dryer], loads, advice: [{ id: 'dryer', name: 'droger', costNow: 1, costBest, bestAt, gain: 0, wait: false }] })!.tip;
    expect(tip(0.32)).toBe('Zet je droger om 13:00 aan. Dat scheelt ± €0,40 per beurt met gisteren.');
    expect(tip(0.32, null)).toContain('Zet je droger nu aan.');
    expect(tip(0.65)).toBeNull();
    expect(tip(0.32, NEXT + 26 * HOUR)).toBeNull();
  });
  it('tells what was on for long, and that it may be more', () => {
    const lights = (hours: number, least = false) => look({ devices: [device({ id: 'l', kind: 'lights', name: 'Lampen', hours, least, long: [{ name: 'Woonkamer', hours }] })] })!;
    expect(lights(5).long).toBeNull();
    expect(lights(11).long).toMatch(/^Woonkamer, licht 11 uur aan\. /);
    expect(lights(11, true).long).toMatch(/^Woonkamer, licht minstens 11 uur aan\. /);
    expect(lights(11, true)).toMatchObject({ partial: true, rows: [{ how: 'minstens 11 uur' }] });
  });
  it('keeps the panels apart when it can read them, and says so when it cannot', () => {
    const noon = (sun: number | null) => passed((i) => (i >= 40 && i < 56 ? { imported: 0, exported: 0.5, sun } : { sun: sun == null ? null : 0 }));
    const read = look({ passed: noon(0.75) })!;
    expect(read.sun).toBeCloseTo(-16 * 0.75 * 0.05);
    expect(read.rest!.cost + read.sun!).toBeCloseTo(read.total);
    expect(look({ passed: noon(null) })).toMatchObject({ sun: null, rest: { name: 'Overig, min je zon' } });
  });
  it('works on the day the clock goes back', () => {
    const from = startOfDay(Date.UTC(2026, 9, 25, 12)), all = Array.from({ length: 100 }, (_, i): Passed => ({ start: from + i * QUARTER, imported: 0.1, exported: 0, sun: null, gap: false }));
    expect(look({ now: from + 34 * HOUR, from, passed: all })!.total).toBeCloseTo(100 * 0.1 * 0.2);
    expect(look({ now: from + 34 * HOUR, from, passed: all.slice(0, 96) })).toBeNull();
  });
});

describe('what each device did', () => {
  const device = (kind: Device['kind'], seen: number, report: Report): Device => ({ id: kind, kind, name: kind, via: '', availability: 'live', simulated: false, seen, problem: null, report });
  const every = (minutes: number, from: number, to: number, make: (at: number) => Device, u: Usage, usual?: { kwh: number; hours: number }) => { for (let at = from; at <= to; at += minutes * MINUTE) u.add(make(at), usual); };
  const day = (u: Usage, kind: Device['kind'], from = MIDNIGHT) => u.of(from, [{ id: kind, kind, name: kind }], { a: 'Bij Sam' })[0];
  const lamps = (on: boolean): Report => ({ rooms: [{ id: 'a', name: 'Kamer A', on, lamps: 2, watts: 50, since: null }, { id: 'tuin', name: 'Tuin', on: true, lamps: 1, watts: 10, since: null }], groups: [{ id: 'tuin', name: 'Tuin', type: 'room', lamps: [], outside: true }], power: { value: on ? 60 : 10, quality: 'estimated' } });

  it('counts the hours of the lamps, not those in the garden, also after a restart', () => {
    const dir = folder(), u = new Usage(dir), lit = (at: number) => device('lights', at, lamps(at >= MIDNIGHT + 16 * HOUR && at < MIDNIGHT + 23 * HOUR));
    every(1, MIDNIGHT, MIDNIGHT + 20 * HOUR, lit, u);
    u.save(MIDNIGHT + 20 * HOUR);
    const again = new Usage(dir);
    every(1, MIDNIGHT + 20 * HOUR, NEXT + HOUR, lit, again);
    const found = day(again, 'lights')!;
    expect(found.hours).toBeCloseTo(7);
    expect(found.long).toEqual([expect.objectContaining({ name: 'Bij Sam' })]);
    expect(found.least).toBe(false);
    expect(sum(found)).toBeCloseTo((24 * 10 + 7 * 50) / 1000);
  });
  it('does not guess what happened while nobody was looking', () => {
    const u = new Usage(folder()), on = (at: number) => device('tv', at, { activity: 'on', power: { value: 100, quality: 'estimated' } });
    every(1, MIDNIGHT + 18 * HOUR, MIDNIGHT + 19 * HOUR, on, u);
    every(1, MIDNIGHT + 22 * HOUR, MIDNIGHT + 23 * HOUR, on, u);
    expect(day(u, 'tv')).toMatchObject({ least: true });
    expect(day(u, 'tv')!.hours).toBeCloseTo(2);
  });
  it('counts one run of the dishwasher, also with a hole, and less when it was stopped', () => {
    const run = { kwh: 1, hours: 2 }, wash = (from: number, to: number) => (at: number) => device('dishwasher', at, { activity: at >= from && at < to ? 'running' : 'on' });
    const whole = new Usage(folder()), make = wash(MIDNIGHT + 19 * HOUR, MIDNIGHT + 21 * HOUR);
    every(4, MIDNIGHT + 18 * HOUR, MIDNIGHT + 19.5 * HOUR, make, whole, run);
    every(4, MIDNIGHT + 20.5 * HOUR, MIDNIGHT + 22 * HOUR, make, whole, run);
    expect(day(whole, 'dishwasher')).toMatchObject({ runs: 1 });
    expect(sum(day(whole, 'dishwasher'))).toBeCloseTo(1);
    const stopped = new Usage(folder());
    every(4, MIDNIGHT + 18 * HOUR, MIDNIGHT + 22 * HOUR, wash(MIDNIGHT + 19 * HOUR, MIDNIGHT + 19.25 * HOUR), stopped, run);
    expect(sum(day(stopped, 'dishwasher'))).toBeLessThan(0.3);
  });
  it('shares a run around midnight between both days and counts it once', () => {
    const u = new Usage(folder());
    every(4, NEXT - 2 * HOUR, NEXT + 3 * HOUR, (at) => device('dishwasher', at, { activity: at >= NEXT - HOUR && at < NEXT + HOUR ? 'running' : 'on' }), u, { kwh: 1, hours: 2 });
    expect(day(u, 'dishwasher')).toMatchObject({ runs: 1 });
    expect(day(u, 'dishwasher', NEXT)).toMatchObject({ runs: null });
    expect(sum(day(u, 'dishwasher')) + sum(day(u, 'dishwasher', NEXT))).toBeCloseTo(1);
  });
  it('keeps what the meter recognised, takes back a mistake, and does not lose the first run to the second', () => {
    const u = new Usage(folder()), match = (since: number, minutes: number, share = 0.95): Match => ({ id: 'dryer', share, since, watts: 2000, busy: false, heating: false, ends: null, blocks: [{ phase: 0, rise: 2000, watts: 2000, start: since, end: since + minutes * MINUTE }] });
    const one = MIDNIGHT + 10 * HOUR, two = MIDNIGHT + 12 * HOUR, seen = () => day(u, 'dryer');
    u.recognised([match(one, 20)], one + 20 * MINUTE);
    u.recognised([match(one, 60)], one + 60 * MINUTE);
    expect(seen()!.runs).toBe(1);
    expect(sum(seen())).toBeCloseTo(2);
    u.recognised([match(one, 60, 0.6)], one + 70 * MINUTE);
    expect(seen()).toBeUndefined();
    u.recognised([match(one, 60)], one + 75 * MINUTE);
    u.recognised([match(two, 60)], two + 60 * MINUTE);
    u.recognised([], two + 5 * HOUR);
    expect(seen()!.runs).toBe(2);
    expect(sum(seen())).toBeCloseTo(4);
  });
  it('believes what Daikin says about yesterday, but not right after midnight', () => {
    const u = new Usage(folder()), pump = (at: number, first: number) => device('heatpump', at, { activity: 'on', yesterday: [first, 0, 0, 1, null, 0, 0, 0, 0, 0, 0, 2] });
    u.add(pump(NEXT + 0.5 * HOUR, 9));
    expect(day(u, 'heatpump')).toBeUndefined();
    u.add(pump(NEXT + 3 * HOUR, 2));
    expect(sum(day(u, 'heatpump'))).toBeCloseTo(5);
    expect(day(u, 'heatpump')!.kwh.get(MIDNIGHT + 23 * HOUR)).toBeCloseTo(0.25);
  });
  it('throws away old days', () => {
    const dir = folder(), u = new Usage(dir), old = startOfDay(MIDNIGHT, -40);
    for (const from of [old, MIDNIGHT]) every(1, from + HOUR, from + 2 * HOUR, (at) => device('tv', at, { activity: 'on' }), u);
    u.save(MIDNIGHT + 3 * HOUR);
    expect(readdirSync(join(dir, 'usage'))).toEqual(['2027-01-13.json']);
  });
});

describe('what Daikin tells about use', () => {
  const used = (heating: (number | null)[], cooling?: number[]) => ({ consumptionData: { value: { electrical: { heating: { d: heating, w: [], m: [] }, ...(cooling && { cooling: { d: cooling } }) } } } });
  const yesterday = [0, 0, 0, 2, 0, 1, 0, 0, 0, 0, 0, 0], today = [1, 1, 1, 1, 0, 0, 0, 0, 4, 3, null, null];
  const account = (climate: object, tank: object = {}) => [{ id: 'pomp', deviceModel: 'Altherma', managementPoints: [{ managementPointType: 'climateControl', ...climate }, { managementPointType: 'domesticHotWaterTank', ...tank }] }, { id: 'a', deviceModel: 'dx4', managementPoints: [{ managementPointType: 'climateControl', ...climate }] }];
  it('takes the twelve blocks of yesterday and adds up heating and cooling', () => {
    const body = account(used([...yesterday, ...today], Array.from({ length: 24 }, () => 1)), used([...yesterday, ...today]));
    expect(parseTank(body).yesterday).toEqual(yesterday);
    expect(parseHome(body).yesterday).toEqual(yesterday.map((n) => n + 1));
    expect(parseAirco(body, 'a').yesterday).toEqual(yesterday.map((n) => n + 1));
  });
  it('leaves it out when Daikin says nothing or something else', () => {
    for (const odd of [{}, { consumptionData: { value: {} } }, { consumptionData: { value: { electrical: { heating: { d: [1, 2] } } } } }, { consumptionData: 'nee' }]) expect(parseHome(account(odd))).not.toHaveProperty('yesterday');
  });
});

describe('the imagined household', () => {
  const stops: (() => Promise<unknown>)[] = [];
  afterEach(async () => { for (const stop of stops.splice(0)) await stop(); });
  it('has a yesterday that adds up on every example day', async () => {
    const app = await startWattf({ dir: folder(), sources: { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => [] } });
    stops.push(() => app.stop());
    for (const name of ['gewoon', 'mist', 'regen', 'zon', 'nacht']) {
      app.engine.show(name, 9);
      const r = app.engine.state().recap!;
      expect(r.rows.reduce((n, x) => n + x.cost, 0) + (r.rest?.cost ?? 0) + (r.sun ?? 0)).toBeCloseTo(r.total);
      expect(r.rest!.cost).toBeGreaterThan(0);
    }
    app.engine.show(null, null);
    expect(app.engine.state().recap).toBeNull();
  });
});

describe('today next to yesterday', () => {
  const day = (from: number, count: number, patch: (i: number) => Partial<Passed> = () => ({})) => Array.from({ length: count }, (_, i): Passed => ({ start: from + i * QUARTER, imported: 0.25, exported: 0, sun: null, gap: false, ...patch(i) }));
  const price = (at: number) => ({ start: Math.floor(at / HOUR) * HOUR, end: Math.floor(at / HOUR) * HOUR + HOUR, market: 0, buy: at < NEXT ? 0.4 : 0.2, sell: 0.05, known: true });
  const at = NEXT + 14 * HOUR + 5 * MINUTE;
  const look = (patch: Partial<Parameters<typeof compareOf>[0]> = {}) => compareOf({ now: at, today: [...day(NEXT, 56), { start: NEXT + 14 * HOUR, imported: 0.1, exported: 0, sun: null, gap: false }], yesterday: day(MIDNIGHT, 96), price, ...patch });
  const seen = (r: ReturnType<typeof look>) => { if (!r || r === 'missed') throw new Error(String(r)); return r; };

  it('stops yesterday at the same time on the clock', () => {
    const r = seen(look());
    expect(r.yesterday.kwh).toBeCloseTo(14 + 1 / 12);
    expect(r.yesterday.cost).toBeCloseTo((14 + 1 / 12) * 0.4);
    expect(r.today).toMatchObject({ kwh: expect.closeTo(14.1), cost: expect.closeTo(2.82) });
    expect(r).toMatchObject({ home: false, fedBack: false, measured: true, text: 'Ongeveer evenveel van het net gehaald als gisteren, maar goedkoper.' });
  });
  it('goes by the clock on a day of 23 hours', () => {
    const now = Date.UTC(2027, 2, 28, 12), before = startOfDay(now, -1); // 14:00 in summer time, the night lost an hour
    const r = seen(look({ now, today: day(startOfDay(now), 52), yesterday: day(before, 96) }));
    expect(r.today.kwh).toBeCloseTo(13);
    expect(r.yesterday.kwh).toBeCloseTo(14);
  });
  it('says so when more use cost less', () => {
    expect(seen(look({ today: day(NEXT, 57, () => ({ imported: 0.35 })) })).text).toBe('Meer van het net gehaald dan gisteren, maar wel goedkoper.');
    expect(seen(look({ today: day(NEXT, 57, () => ({ imported: 0.1 })) })).text).toBe('Minder van het net gehaald dan gisteren.');
  });
  it('speaks of use only when it can read the panels', () => {
    const sunny = (i: number) => ({ imported: 0, exported: 0.1, sun: i < 200 ? 0.3 : 0 }), both = { today: day(NEXT, 57, sunny), yesterday: day(MIDNIGHT, 96, sunny) };
    const r = seen(look(both));
    expect(r).toMatchObject({ home: true, fedBack: true, text: 'Ongeveer evenveel verbruikt als gisteren.' });
    expect(r.yesterday.kwh).toBeCloseTo((14 + 1 / 12) * 0.8);
    expect(r.today.cost).toBeLessThan(0);
    expect(seen(look({ ...both, yesterday: day(MIDNIGHT, 96) })).home).toBe(false);
  });
  it('stops where the panels were last read, when that is only a little behind', () => {
    const sun = (known: number) => ({ today: day(NEXT, 57, (i) => ({ sun: i < known ? 0.1 : null })), yesterday: day(MIDNIGHT, 96, () => ({ sun: 0.1 })) });
    expect(seen(look(sun(54)))).toMatchObject({ home: true, until: NEXT + 13.5 * HOUR, today: { kwh: expect.closeTo(54 * 0.35) }, yesterday: { kwh: expect.closeTo(54 * 0.35) } });
    expect(seen(look(sun(40)))).toMatchObject({ home: false, until: at });
  });
  it('does not compare when a moment that matters was missed', () => {
    expect(look({ today: day(NEXT, 40) })).toBe('missed');
    expect(look({ yesterday: day(MIDNIGHT, 96).slice(1) })).toBe('missed');
    // energy from before midnight may have landed in today, and the other way around
    expect(look({ today: day(NEXT, 57, (i) => ({ gap: i < 3 })) })).toBe('missed');
    expect(look({ yesterday: day(MIDNIGHT, 96, (i) => ({ gap: i === 56 })) })).toBe('missed');
    // what happened later yesterday does not matter
    expect(seen(look({ yesterday: day(MIDNIGHT, 60) })).measured).toBe(true);
  });
  it('keeps the kWh after an interruption, and calls the euros an estimate', () => {
    expect(seen(look({ today: day(NEXT, 57, (i) => ({ gap: i > 2 && i < 20 })) }))).toMatchObject({ measured: false, today: { kwh: 14.25 } });
  });
  it('waits until there is something to compare, and for the first reading of a quarter', () => {
    expect(look({ now: NEXT + 5 * HOUR })).toBeNull();
    expect(seen(look({ today: day(NEXT, 56) })).today.kwh).toBeCloseTo(14);
  });
});
