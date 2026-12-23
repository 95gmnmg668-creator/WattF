import { spawn } from 'node:child_process';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.ts';
import type { Sources } from '../server/engine.ts';
import { checkMeter, linkDishwasher, startMeter } from '../server/meter.ts';
import { startFakeHome, type FakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { market, weather } from './helpers.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-meter-'));
const sources = (isDay: boolean): Sources => ({
  market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }),
  weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24, () => ({ isDay, radiation: isDay ? 200 : 0 }))
});
const hostOf = (home: FakeHome, id: string) => (home.config.devices.find((d) => d.id === id)!.link as { host: string }).host;

let home: FakeHome, sun = 0, stop: (() => Promise<void>) | undefined;
beforeEach(async () => { sun = 0; home = await startFakeHome(() => houseAt(20, { temperature: 7, sun })); });
afterEach(async () => { await stop?.(); stop = undefined; await home.close(); });

it('contacts the P1 meter only, and only to read', async () => {
  const contacted = new Set<string>(), note = (message: unknown) => { const { request } = message as { request: { host: string; getHeader(name: string): unknown } }; contacted.add(String(request.getHeader('host'))); };
  subscribe('http.client.request.start', note);
  const dir = folder();
  // other devices in the usual configuration are not used
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ devices: home.config.devices }));
  await checkMeter(hostOf(home, 'p1'));
  const running = await startMeter(hostOf(home, 'p1'), { dir, sources: sources(false) });
  stop = () => running.stop();
  running.asked();
  await running.engine.hub.poll(true);
  await running.engine.hub.poll(true);
  unsubscribe('http.client.request.start', note);
  expect([...contacted]).toEqual([new URL(hostOf(home, 'p1')).host]);
  expect(home.requests.length).toBeGreaterThanOrEqual(3);
  expect(home.requests.every((r) => r.device === 'p1' && r.method === 'GET')).toBe(true);
  const state = running.engine.state();
  expect(state.devices.filter((d) => d.availability === 'live').map((d) => d.id)).toEqual(['p1']);
  expect(state.devices.filter((d) => d.availability !== 'unlinked').map((d) => d.id)).toEqual(['p1']);
  expect(state.saved).toBeNull();
  expect(state.demo).toBeNull();
});

it('leaves the meter alone when reading on is off and no screen is open, and after stopping', async () => {
  let now = 0;
  const dir = folder();
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ keepReading: false }));
  const running = await startMeter(hostOf(home, 'p1'), { dir, sources: sources(false), now: () => now }), poll = vi.spyOn(running.engine.hub, 'poll');
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await wait(1200);
  expect(home.requests).toEqual([]);
  running.asked();
  await vi.waitFor(() => expect(home.requests.length).toBe(1), 3000);
  now = 120_000;
  poll.mockClear();
  await wait(1200);
  expect(poll).not.toHaveBeenCalled();
  running.asked();
  await vi.waitFor(() => expect(poll).toHaveBeenCalled(), 3000);
  await running.stop();
  poll.mockClear();
  await wait(1200);
  expect(poll).not.toHaveBeenCalled();
}, 15_000);

it('says to wait with the laundry during a peak, without reading any appliance', async () => {
  // in the middle of the day: laundry never has to wait until the night
  const noon = startOfDay(Date.now()) + 12 * HOUR, cheap = noon + 3 * HOUR;
  const dear: Sources = { ...sources(false), market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, (i) => (from + i * HOUR < cheap ? 1 : 0.02)), used: ['test'], failed: [], checked: 0, differs: 0 }) };
  const running = await startMeter(hostOf(home, 'p1'), { dir: folder(), sources: dear, clock: () => noon });
  stop = () => running.stop();
  await running.engine.hub.poll(true);
  const { plan } = running.engine.state();
  expect(plan.mood).toBe('wait');
  expect(plan.group.names).toContain('wasmachine');
  expect(home.requests.every((r) => r.device === 'p1')).toBe(true);
});

it('looks at the dishwasher once it is linked, and cannot start it', async () => {
  const dir = folder(), link = home.config.devices.find((d) => d.kind === 'dishwasher')!.link!;
  if (link.type !== 'homeconnect') throw new Error('unexpected fixture');
  const asked: string[] = [], real = fetch;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => { if (init?.body) asked.push(String(init.body as URLSearchParams)); return real(url, init); });
  await linkDishwasher('voorbeeld', dir, link.base);
  vi.unstubAllGlobals();
  expect(asked[0]).toContain('Dishwasher-Monitor');
  expect(asked[0]).not.toContain('Control');
  const running = await startMeter(hostOf(home, 'p1'), { dir, sources: sources(false), dishwasher: { clientId: 'voorbeeld', base: link.base } });
  stop = () => running.stop();
  await running.engine.hub.poll(true);
  const state = running.engine.state(), machine = state.devices.find((d) => d.id === 'dishwasher')!;
  // it tells for itself whether it is on, so there is nothing to learn
  expect(machine.recognise).toBeUndefined();
  expect(state.devices.find((d) => d.id === 'dryer')!.recognise).toBeDefined();
  expect(machine).toMatchObject({ availability: 'live', report: { activity: 'on', door: 'closed' } });
  expect(machine.control).toBeUndefined();
  expect(home.requests.filter((r) => r.device !== 'p1' && r.device !== 'bosch')).toEqual([]);
  expect(home.requests.filter((r) => r.method === 'PUT')).toEqual([]);
});

it('refuses another device and an address outside the home', async () => {
  await expect(checkMeter(hostOf(home, 'washer'))).rejects.toThrow('geen P1-meter');
  await expect(checkMeter('8.8.8.8')).rejects.toThrow('niet in je eigen netwerk');
  expect(home.requests).toEqual([{ device: 'washer', method: 'GET', path: '/api' }]);
});

it('knows the use inside the house after dark, and by day only what passes the meter', async () => {
  const at = async (isDay: boolean) => {
    const running = await startMeter(hostOf(home, 'p1'), { dir: folder(), sources: sources(isDay) });
    await running.engine.hub.poll(true);
    const state = running.engine.state();
    await running.stop();
    return state;
  };
  const evening = await at(false);
  expect(evening.net).toBeGreaterThan(0);
  expect(evening.use).toBeCloseTo(evening.net!);
  sun = 3;
  const day = await at(true);
  expect(day.net).toBeLessThan(0);
  expect(day.use).toBeNull();
});

it('starts and stops as a program, with its data in one folder', async () => {
  const dir = folder(), root = join(import.meta.dirname, '..');
  const child = spawn(process.execPath, ['server/meter.ts', hostOf(home, 'p1')], { cwd: root, env: { ...process.env, WATTF_DATA: dir, PORT: '4795', HOST: '127.0.0.1' } });
  let text = '';
  child.stdout.on('data', (c) => { text += c; });
  await vi.waitFor(() => expect(text).toContain('Stoppen: Control en C'), 15_000);
  const ended = new Promise((r) => child.once('exit', r));
  child.kill('SIGHUP');
  expect(await ended).toBe(0);
  expect(readdirSync(dir)).toEqual(['meter']);
  expect(existsSync(join(dir, 'meter', 'meter.json'))).toBe(true);
}, 30_000);

it('asks for a code on the home network and refuses everything outside it', async () => {
  const running = await startMeter(hostOf(home, 'p1'), { dir: folder(), sources: sources(false) });
  stop = () => running.stop();
  const server = createApp(running, folder(), running.asked);
  const status = (remoteAddress: string) => new Promise<number>((done) => {
    const res = { headersSent: false, writeHead(code: number) { done(code); return res; }, end() { return res; } };
    server.emit('request', { method: 'GET', url: '/api/state', headers: { host: '192.168.1.5:4780' }, socket: { remoteAddress } }, res);
  });
  expect(await Promise.all(['192.168.1.20', '::ffff:192.168.1.20', '127.0.0.1', '203.0.113.9'].map(status))).toEqual([401, 401, 200, 403]);
});
