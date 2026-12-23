import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KeepAwake } from '../server/awake.ts';
import { startMeter } from '../server/meter.ts';
import { Readings } from '../server/readings.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import type { Device, Report } from '../shared/types.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { MIDNIGHT, market, weather } from './helpers.ts';

const MINUTE = 60_000, SECOND = 1000;
const folder = () => mkdtempSync(join(tmpdir(), 'wattf-readings-'));
const device = (kind: Device['kind'], seen: number, report: Report): Device => ({ id: kind, kind, name: kind, via: '', availability: 'live', simulated: false, seen, problem: null, report });
const meter = (at: number, ...watts: number[]) => device('grid', at, { phases: watts, power: { value: watts.reduce((a, b) => a + b, 0), quality: 'measured' } });
const lines = (dir: string, name: string) => readFileSync(join(dir, 'readings', name), 'utf8').trim().split('\n').map((l) => l.split(','));
const feed = (r: Readings, from: number, to: number, watts: (at: number) => number[] = () => [100, 200, 300]) => { for (let at = from; at < to; at += 5 * SECOND) r.add(meter(at, ...watts(at))); };

describe('the course of the day', () => {
  it('keeps a quiet hour small and a step exact', () => {
    const dir = folder(), r = new Readings(dir, MIDNIGHT), on = MIDNIGHT + 30 * MINUTE + 25 * SECOND;
    feed(r, MIDNIGHT, MIDNIGHT + HOUR, (at) => [100 + (at % 7), 200, at >= on ? 2300 : 300]);
    r.close();
    const rows = lines(dir, 'meter-2027-01-13.csv'), i = rows.findIndex((x) => x[3] === '2300');
    expect(rows.length).toBeLessThan(65);
    expect(Number(rows[i]![0]) * 1000).toBe(on);
    expect(Number(rows[i - 1]![0]) * 1000).toBe(on - 5 * SECOND);
  });
  it('leaves a hole as a hole and counts it, also after a restart', () => {
    const dir = folder(), r = new Readings(dir, MIDNIGHT + 8 * HOUR);
    feed(r, MIDNIGHT + 8 * HOUR, MIDNIGHT + 9 * HOUR);
    expect(r.missedToday(MIDNIGHT + 9 * HOUR)).toBe(0);
    feed(r, MIDNIGHT + 11 * HOUR, MIDNIGHT + 12 * HOUR);
    expect(r.missedToday(MIDNIGHT + 12 * HOUR)).toBe(120);
    expect(r.missedToday(MIDNIGHT + 13 * HOUR)).toBe(180);
    r.close();
    const again = new Readings(dir, MIDNIGHT + 13 * HOUR);
    expect(again.missedToday(MIDNIGHT + 13 * HOUR)).toBe(180);
    const times = lines(dir, 'meter-2027-01-13.csv').map((x) => Number(x[0]) * 1000);
    expect(times.filter((t) => t >= MIDNIGHT + 9 * HOUR && t < MIDNIGHT + 11 * HOUR)).toEqual([]);
  });
  it('goes on in a new file after midnight and counts a night that was missed', () => {
    const dir = folder(), r = new Readings(dir, MIDNIGHT - HOUR);
    feed(r, MIDNIGHT - HOUR, MIDNIGHT + HOUR);
    expect(r.missedToday(MIDNIGHT + HOUR)).toBe(0);
    r.close();
    expect(readdirSync(join(dir, 'readings'))).toEqual(['meter-2027-01-12.csv', 'meter-2027-01-13.csv']);
    expect(new Readings(dir, MIDNIGHT + 24 * HOUR + 7 * HOUR).missedToday(MIDNIGHT + 31 * HOUR)).toBe(420);
  });
  it('writes the temperatures of the water and the room', () => {
    const dir = folder(), r = new Readings(dir, MIDNIGHT);
    r.add(device('boiler', MIDNIGHT, { temperature: 43, target: 50, activity: 'on', heats: 'always' }));
    r.add(device('heatpump', MIDNIGHT, { temperature: 20.5, target: 20, outside: 4, activity: 'on' }));
    r.add(device('heatpump', MIDNIGHT + 15 * MINUTE, { activity: 'on', outside: 4 }));
    r.close();
    const second = String(MIDNIGHT / 1000);
    expect(lines(dir, 'temperature-2027-01.csv')).toEqual([[second, 'boiler', '43', '50', '', 'on', 'always'], [second, 'heatpump', '20.5', '20', '4', 'on', '']]);
  });
  it('throws away old readings and nothing else', () => {
    const dir = folder(), place = join(dir, 'readings');
    mkdirSync(place);
    for (const name of ['meter-2026-12-08.csv', 'meter-2026-12-09.csv', 'temperature-2025-11.csv', 'temperature-2025-12.csv', 'mijn-notities.csv']) writeFileSync(join(place, name), '');
    new Readings(dir, MIDNIGHT);
    expect(readdirSync(place)).toEqual(['meter-2026-12-09.csv', 'mijn-notities.csv', 'temperature-2025-12.csv']);
  });
  it('goes on when nothing can be written', () => {
    const dir = folder(), warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    writeFileSync(join(dir, 'readings'), 'in de weg');
    const r = new Readings(dir, MIDNIGHT);
    expect(() => feed(r, MIDNIGHT, MIDNIGHT + 2 * MINUTE)).not.toThrow();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('reading on', () => {
  const stops: (() => Promise<unknown>)[] = [];
  afterEach(async () => { for (const stop of stops.splice(0).reverse()) await stop(); });

  it('reads the meter without a screen, not the dishwasher, and stops when someone turns it off', async () => {
    const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), dir = folder();
    stops.push(() => home.close());
    const link = (id: string) => home.config.devices.find((d) => d.id === id)!.link!, p1 = link('p1') as { host: string }, bosch = link('dishwasher') as { base: string };
    const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24) };
    const running = await startMeter(p1.host, { dir, sources, dishwasher: { clientId: 'voorbeeld', base: bosch.base } });
    stops.push(() => running.stop());
    await vi.waitFor(() => expect(home.requests.length).toBeGreaterThanOrEqual(1), 3000);
    expect(new Set(home.requests.map((r) => r.device))).toEqual(new Set(['p1']));
    expect(running.engine.state().background).toMatchObject({ missed: 0, awake: false });
    running.engine.settings.update({ keepReading: false });
    const poll = home.requests.length;
    await new Promise((r) => setTimeout(r, 6500));
    expect(home.requests.length).toBe(poll);
  }, 15_000);

  it('keeps the computer awake only when asked, and ends together with it', async () => {
    const dir = folder(), tool = join(dir, 'caffeinate'), told = join(dir, 'told');
    writeFileSync(tool, `#!/bin/sh\necho "$@" > ${told}\nexec sleep 30\n`);
    chmodSync(tool, 0o700);
    const mac = new KeepAwake(true, tool);
    expect(mac.on).toBe(false);
    mac.set(true);
    await vi.waitFor(() => expect(existsSync(told) && readFileSync(told, 'utf8').trim()).toBe(`-s -w ${process.pid}`), 3000);
    expect(mac.on).toBe(true);
    mac.set(false);
    expect(mac.on).toBe(false);
    const other = new KeepAwake(false, tool);
    other.set(true);
    expect(other.on).toBe(false);
  });
  it('says so when the computer cannot be kept awake', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), mac = new KeepAwake(true, '/bestaat/niet');
    mac.set(true);
    await vi.waitFor(() => expect(mac.on).toBe(false));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
