import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, isLocalName } from '../server/app.ts';
import { loadConfig, parseConfig } from '../server/config.ts';
import type { Sources } from '../server/engine.ts';
import { History } from '../server/history.ts';
import { startWattf, type Running } from '../server/setup.ts';
import { combine } from '../server/sources/prices.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { State } from '../shared/types.ts';
import { at, market, MIDNIGHT, weather } from './helpers.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-'));
const sources: Sources = {
  market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }),
  weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24)
};
const offline: Sources = { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => { throw new Error('geen internet'); } };

let running: Running | undefined, close: (() => void) | undefined;
afterEach(async () => { close?.(); await running?.stop(); running = close = undefined; });

async function open(options: Parameters<typeof startWattf>[0]) {
  running = await startWattf(options);
  await running.engine.hub.poll(true);
  const server = createApp(running, folder());
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  close = () => { server.closeAllConnections(); server.close(); };
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    base,
    get: async () => (await fetch(`${base}/api/state`)).json() as Promise<State>,
    put: (path: string, body: unknown, headers = {}) => fetch(base + path, { method: 'PUT', body: JSON.stringify(body), headers })
  };
}

it('shows what is at home while the internet does not answer', async () => {
  const silent = () => new Promise<never>(() => { /* never */ }), app = await open({ dir: folder(), sources: { market: silent, weather: silent } });
  const { devices, sources: told } = await app.get();
  expect(devices.some((d) => d.availability === 'live')).toBe(true);
  expect(told.every((s) => !s.ok)).toBe(true);
}, 15_000);

describe('demo', () => {
  let app: Awaited<ReturnType<typeof open>>;
  beforeEach(async () => { app = await open({ dir: folder(), sources }); });
  const example = async (day: string | null, hour: number | null = null) => (await app.put('/api/demo', { day, hour })).json() as Promise<State>;

  it('marks every device as imitated', async () => {
    const { devices, demo } = await app.get();
    expect(demo).not.toBeNull();
    expect(devices).toHaveLength(20);
    expect(devices.every((d) => d.simulated)).toBe(true);
  });
  it('warns during a cold and foggy evening', async () => {
    const s = await example('mist', 17.5);
    expect(s.plan).toMatchObject({ mood: 'wait', peak: { active: true } });
    expect(s.plan.peak!.top).toBeCloseTo(1.18);
    expect(s.money.perHour).toBeCloseTo((0.9 + 15 * 0.085) * 1.18, 1);
    expect(s.weather!.code).toBe(45);
  });
  it('says to use surplus on a sunny afternoon', async () => {
    const s = await example('zon', 13);
    expect(s.plan.mood).toBe('use');
    expect(s.money.exporting).toBe(true);
  });
  it('notices rooms that have been lit all day', async () => {
    const s = await example('gewoon', 21.5);
    expect(s.lights).toMatchObject({ names: ['Kamer A', 'Kamer B'], hours: 14 });
    await app.put('/api/settings', { roomNames: { 'kamer-0': 'Robin' } });
    expect((await app.get()).lights!.names).toEqual(['Robin', 'Kamer B']);
  });
  it('fetches the weather of the chosen town at once and remembers it', async () => {
    await running!.stop();
    const dir = folder(), asked: { lat: number; lon: number }[] = [];
    app = await open({ dir, sources: { ...sources, weather: (place) => { asked.push(place); return sources.weather(place); } }, only: parseConfig({ devices: [] }) });
    await app.put('/api/settings', { place: 'Groningen' });
    await app.put('/api/settings', { home: false });
    expect(asked).toEqual([{ lat: 52.1, lon: 5.2 }, { lat: 53.22, lon: 6.57 }]);
    expect(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))).toMatchObject({ place: 'Groningen' });
    expect((await app.put('/api/settings', { place: 'Nergens' })).status).toBe(400);
    expect((await app.put('/api/settings', { place: 'toString' })).status).toBe(400);
    await app.put('/api/settings', { place: 'Hoorn (Fryslân)' });
    expect(asked.at(-1)).toEqual({ lat: 53.41, lon: 5.35 });
  });
  it('lets the time of an example day run on', async () => {
    let ms = Date.now();
    const { engine } = running = (await running!.stop(), await startWattf({ dir: folder(), sources, clock: () => ms }));
    engine.show('zon', 18);
    const start = engine.now();
    ms += 90 * 60_000;
    expect(engine.now() - start).toBe(1.5 * HOUR);
    expect(engine.state().weather!.isDay).toBe(false);
    engine.show('zon', 18);
    expect(engine.now()).toBe(start);
  });
  it('answers a question over the network', async () => {
    await example('mist', 17.5);
    const post = (body: unknown, headers = {}) => fetch(`${app.base}/api/ask`, { method: 'POST', body: JSON.stringify(body), headers });
    expect(await (await post({ text: 'kan de was aan?' })).json()).toMatchObject({ intent: 'when', say: expect.stringContaining('Liever') });
    expect((await post({ text: '' })).status).toBe(400);
    expect((await post({ text: 'hoi' }, { origin: 'http://ergens.nl' })).status).toBe(403);
  });
  it('keeps the last three hours, also just after midnight', async () => {
    for (const day of ['gewoon', null]) for (const hour of [0, 1.5, 13]) {
      const { now, past, plan } = await example(day, hour), start = Math.floor(now / HOUR) * HOUR;
      expect(past.map((p) => p.start)).toEqual([start - 3 * HOUR, start - 2 * HOUR, start - HOUR]);
      expect(past.at(-1)!.end).toBe(plan.ring[0]!.start);
    }
    // yesterday's hours of a fixed contract cost the same
    await app.put('/api/settings', { contract: 'fixed', fixedBuy: 0.31 });
    const real = Date.now, midnight = startOfDay(Date.now());
    Date.now = () => midnight + HOUR / 2;
    try { expect((await example(null)).past.map((p) => p.price)).toEqual([0.31, 0.31, 0.31]); } finally { Date.now = real; }
  });
  it('shows unknown instead of zero when the meter fails', async () => {
    running!.fake!.broken.add('p1');
    const far = Date.now() + HOUR;
    expect(running!.engine.hub.devices(far).find((d) => d.id === 'p1')).toMatchObject({ availability: 'offline', report: {} });
  });
  it('gives no advice about hot water while the temperature is unknown', () => {
    const { engine } = running!, all = engine.hub.devices();
    engine.show('gewoon', 8.5);
    const advised = (patch: object) => {
      engine.hub.devices = () => all.map((d) => (d.id === 'boiler' ? { ...d, availability: 'live' as const, report: { activity: 'off' as const, temperature: 41, target: 50 }, ...patch } : d));
      return engine.state().plan.advice.some((a) => a.id === 'boiler');
    };
    try {
      expect(advised({})).toBe(true);
      expect(advised({ availability: 'stale' })).toBe(false);
      expect(advised({ report: { activity: 'off', target: 50 } })).toBe(false);
      expect(advised({ report: { activity: 'running', temperature: 41, target: 50 } })).toBe(false);
    } finally { Reflect.deleteProperty(engine.hub, 'devices'); }
  });
  it('leaves the heating alone until someone says yes, and only for the hours that were asked', async () => {
    const target = (s: State) => s.devices.find((d) => d.kind === 'heatpump')!.report.target;
    const say = async (id: string, yes: boolean) => (await app.put('/api/heating', { id, yes })).json() as Promise<State>;
    const { engine } = running!, asked = await example('gewoon', 8.5), tip = asked.heating!;
    expect(tip).toMatchObject({ asks: true, answer: null, target: 19.5 });
    const during = (ms: number) => { const start = engine.now(); engine.now = () => ms; try { return target(engine.state()); } finally { Reflect.deleteProperty(engine, 'now'); expect(engine.now()).toBeGreaterThanOrEqual(start); } };
    const { warm, rest } = tip;
    // nobody answered, someone answered another question, or someone said no
    expect(during(warm!.start)).toBe(19.5);
    expect((await say('oud', true)).heating).toMatchObject({ answer: null });
    expect(during(warm!.start)).toBe(19.5);
    expect((await say(tip.id, false)).heating).toBeNull();
    expect(during(warm!.start)).toBe(19.5);

    await example('gewoon', 8.5);
    const agreed = await say(tip.id, true);
    expect(agreed.heating).toMatchObject({ id: tip.id, answer: 'yes' });
    expect(target(agreed)).toBe(19.5);
    expect(during(warm!.start)).toBe(20);
    expect(during(rest!.start)).toBe(19);
    // changing your mind puts everything back, also the question. Only a no to the question itself keeps it away
    expect((await say(tip.id, false)).heating).toMatchObject({ id: tip.id, answer: null });
    expect(during(warm!.start)).toBe(19.5);
    expect((await say(tip.id, false)).heating).toBeNull();
    expect(during(warm!.start)).toBe(19.5);

    await example('gewoon', 8.5);
    await say(tip.id, true);
    expect(during(rest!.end)).toBe(19.5);
    expect(running!.fake!.requests.filter((r) => r.device === 'homeassistant').every((r) => r.method === 'GET')).toBe(true);
    expect((await app.put('/api/heating', { id: tip.id })).status).toBe(400);
  });
  it('keeps devices without a connection unknown', async () => {
    expect((await app.get()).devices.find((d) => d.id === 'airfryer')).toMatchObject({ availability: 'unlinked', report: {}, seen: null });
  });
  it('refuses bad settings and other websites', async () => {
    expect((await app.put('/api/settings', { worthDay: 'veel' })).status).toBe(400);
    expect((await app.put('/api/settings', { iets: 1 })).status).toBe(400);
    expect((await app.put('/api/settings', { home: false }, { origin: 'https://elders.example' })).status).toBe(403);
    expect((await app.put('/api/demo', { day: 'maan', hour: 1 })).status).toBe(400);
    expect((await app.get()).settings.home).toBe(true);
  });
});

it('works without internet and says so', async () => {
  const s = await (await open({ dir: folder(), sources: offline })).get();
  expect(s.sources.every((x) => !x.ok)).toBe(true);
  expect(s.money).toMatchObject({ perHour: null, soFar: null });
});

describe('own home', () => {
  it('reads configured devices, never shares secrets and keeps settings', async () => {
    const fake = await startFakeHome(() => houseAt(12, { temperature: 7, sun: 0 })), dir = folder();
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ devices: fake.config.devices.filter((d) => ['p1', 'lights', 'heatpump'].includes(d.id)) }));
    const app = await open({ dir, sources });
    const s = await app.get();
    expect(s.demo).toBeNull();
    expect(s.devices.map((d) => [d.id, d.simulated, d.availability])).toEqual([['p1', false, 'live'], ['heatpump', false, 'live'], ['lights', false, 'live']]);
    expect(JSON.stringify(s)).not.toMatch(/voorbeeld|127\.0\.0\.1/);
    expect((await app.put('/api/demo', { day: null, hour: null })).status).toBe(404);
    await app.put('/api/settings', { contract: 'zonneplan' });
    expect(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')).contract).toBe('zonneplan');
    await fake.close();
  });
  it('is honest about the use inside the house when the panels cannot be read', async () => {
    const fake = await startFakeHome(() => houseAt(13, { temperature: 17, sun: 4 })), dir = folder();
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ devices: fake.config.devices.filter((d) => d.id === 'p1') }));
    const s = await (await open({ dir, sources })).get();
    expect(s).toMatchObject({ use: null, rest: null, money: { exporting: true } });
    expect(s.money.perHour).not.toBeNull();
    await fake.close();
  });
  it('explains what is wrong with the configuration', () => {
    const dir = folder();
    writeFileSync(join(dir, 'config.json'), JSON.stringify({ devices: [{ id: 'x', kind: 'raket', name: 'X' }] }));
    expect(() => loadConfig(dir)).toThrow(/config\.json klopt niet/);
  });
});

describe('history', () => {
  it('splits energy over quarters and survives a restart', () => {
    const dir = folder(), first = new History(dir);
    first.add({ at: at(10), imported: 100, exported: 5, sun: 50 });
    first.add({ at: at(10.25), imported: 100.4, exported: 5, sun: 50.1 });
    first.save();
    const second = new History(dir);
    second.add({ at: at(12.25), imported: 102.4, exported: 5, sun: null });
    const quarters = second.quarters('2027-01-13');
    expect(quarters).toHaveLength(9);
    expect(quarters[0]).toMatchObject({ gap: false, sun: expect.closeTo(0.1) });
    expect(quarters[1]).toMatchObject({ gap: true, sun: null });
    expect(quarters.reduce((n, q) => n + q.imported, 0)).toBeCloseTo(2.4);
  });
  it('ignores a replaced meter', () => {
    const h = new History(folder());
    h.add({ at: at(1), imported: 5000, exported: 0, sun: null });
    h.add({ at: at(1.1), imported: 3, exported: 0, sun: null });
    expect(h.quarters('2027-01-13')).toEqual([]);
  });
  it('learns a daily pattern only from measured quarters', () => {
    const h = new History(folder());
    for (let i = 0; i <= 5 * 96; i++) h.add({ at: MIDNIGHT + (i * HOUR) / 4, imported: i * 0.1, exported: 0, sun: null });
    expect(h.pattern(at(5 * 24 + 1))[9]).toBeCloseTo(0.4);
    expect(new History(folder()).pattern(at(24)).every((x) => x === null)).toBe(true);
  });
});

it('prefers exact prices, but trusts ANWB when they disagree', () => {
  const exact = market(at(0), 3, () => 0.1743), anwb = [{ start: at(0), market: 0.17, allIn: 0.3 }, { start: at(1), market: 0.25, allIn: 0.38 }];
  const r = combine(exact, anwb, null);
  expect(r.slots.map((s) => s.market)).toEqual([0.1743, 0.25, 0.1743]);
  expect(r).toMatchObject({ checked: 1, differs: 1, failed: ['EnergyZero'] });
});

it('only answers to names on the home network', () => {
  expect(['localhost:4780', '192.168.1.5:4780', 'wattf.local', '[::1]:4780', 'wattf'].every((h) => isLocalName(h))).toBe(true);
  expect(['kwaad.example', '', undefined, 'wattf.local.example.com'].some((h) => isLocalName(h))).toBe(false);
});
