import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { checkMeter, startMeter, unreachable } from '../server/meter.ts';
import { startFakeHome, type FakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { Updater } from '../server/update.ts';
import { VersionWatch } from '../server/version.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import { market, weather } from './helpers.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-upkeep-'));
const own = { sha: 'a'.repeat(40), at: Date.UTC(2026, 11, 24, 9) }, next = { sha: 'b'.repeat(40), at: own.at + HOUR };

let home: FakeHome, server: http.Server, base: string, dir: string, latest: () => Promise<typeof own>, running: Awaited<ReturnType<typeof startMeter>>;
const request = () => join(dir, 'update-request'), answer = () => join(dir, 'status.json');
const tell = (phase: string, sha: string, at = Date.now(), problem = '') => writeFileSync(answer(), JSON.stringify({ phase, sha, at, problem }));
const put = (at: number, headers = {}) => fetch(`${base}/api/update`, { method: 'PUT', headers, body: JSON.stringify({ at }) });
const version = async () => ((await (await fetch(`${base}/api/state`)).json()) as { version: unknown }).version;

beforeEach(async () => {
  home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 }));
  dir = join(folder(), 'meter');
  mkdirSync(dir);
  latest = async () => next;
  const watch = new VersionWatch(own, () => latest(), new Updater(request(), answer()));
  running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, {
    dir, version: watch, extra: ['Waterkoker'],
    sources: { market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24, () => ({})) }
  });
  await watch.look();
  server = createApp(running, dir);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => { server.closeAllConnections(); server.close(); await running.stop(); await home.close(); });

it('asks for a new version only when someone approves the one that was on the screen', async () => {
  expect(await version()).toEqual({ at: own.at, newest: false, next: next.at, update: { phase: 'ready', problem: '' } });
  expect(existsSync(request())).toBe(false);
  expect((await put(next.at, { origin: 'http://elders.example' })).status).toBe(403);
  // a newer one came after the screen was drawn
  latest = async () => ({ sha: 'c'.repeat(40), at: next.at + HOUR });
  expect((await put(next.at)).status).toBe(409);
  expect(existsSync(request())).toBe(false);
  latest = async () => next;
  expect((await put(next.at)).status).toBe(200);
  expect(readFileSync(request(), 'utf8')).toBe(next.sha);
  expect(await version()).toMatchObject({ update: { phase: 'busy' } });
  expect((await put(next.at)).status).toBe(409);
});

it('only looks for a new version when a WattF screen asks', async () => {
  const look = (headers = {}) => fetch(`${base}/api/update`, { method: 'POST', headers });
  expect((await look({ origin: 'http://elders.example' })).status).toBe(403);
  expect((await look()).status).toBe(200);
  expect(existsSync(request())).toBe(false);
});

it('waits for a recording that is still running', async () => {
  expect(running.engine.recogniser!.start('washer')).toBe(true);
  expect((await put(next.at)).status).toBe(409);
  expect(existsSync(request())).toBe(false);
});

it('tells how the update went', () => {
  const updater = new Updater(request(), answer()), now = Date.now();
  expect(updater.state(next.sha)).toEqual({ phase: 'ready', problem: '' });
  tell('failed', next.sha, now, 'Downloaden lukt niet.');
  expect(updater.state(next.sha)).toEqual({ phase: 'failed', problem: 'Downloaden lukt niet.' });
  expect(updater.state('c'.repeat(40)).phase).toBe('ready');
  // trying again: the answer about the last time does not count any more
  updater.ask(next.sha, now + 5000);
  expect(updater.state(next.sha, now + 6000).phase).toBe('busy');
  tell('busy', next.sha, now + 7000);
  expect(updater.state(next.sha, now + 8000).phase).toBe('busy');
  // the power went out halfway
  expect(updater.state(next.sha, now + HOUR)).toEqual({ phase: 'failed', problem: 'Het duurde te lang.' });
  tell('done', next.sha, now + 9000);
  expect(updater.state(null, now + 10_000).phase).toBe('ready');
});

it('cannot update by itself where nothing installs it', async () => {
  const watch = new VersionWatch(own, async () => next);
  await watch.look();
  expect(watch.current!.update).toBeNull();
  expect(await watch.approve(next.at)).toBeTypeOf('string');
});

it('gives a copy of the readings without any login', async () => {
  mkdirSync(join(dir, 'readings'), { recursive: true });
  writeFileSync(join(dir, 'readings', 'meter-2026-12-24.csv'), '1,2,3\n');
  running.engine.settings.update({ unloader: 'Robin' });
  writeFileSync(join(dir, 'kliko.json'), '{}');
  for (const name of ['tokens.json', 'access.json', 'agenda.json', 'meter.json']) writeFileSync(join(dir, name), '"geheim"');
  const res = await fetch(`${base}/api/backup`), copy = join(folder(), 'kopie.tar.gz'), to = folder();
  expect(res.headers.get('content-disposition')).toMatch(/wattf-reservekopie-\d{4}-\d\d-\d\d\.tar\.gz/);
  writeFileSync(copy, Buffer.from(await res.arrayBuffer()));
  execFileSync('tar', ['-xzf', copy, '-C', to]);
  const names = execFileSync('tar', ['-tzf', copy], { encoding: 'utf8' });
  expect(names).toContain('meter/readings/meter-2026-12-24.csv');
  expect(names).toContain('meter/kliko.json');
  expect(names).not.toMatch(/tokens|access|agenda/);
  expect(JSON.parse(readFileSync(join(to, 'meter', 'meter.json'), 'utf8'))).toEqual({ host: expect.any(String) });
  expect(JSON.parse(readFileSync(join(to, 'meter', 'eigen.json'), 'utf8'))).toMatchObject({ list: [{ name: 'Waterkoker' }] });
  expect(JSON.parse(readFileSync(join(to, 'meter', 'settings.json'), 'utf8'))).toMatchObject({ unloader: 'Robin' });
  await expect.poll(() => running.engine.state().backup!.at).toBeGreaterThan(Date.now() - 60_000);
});

it('shows the code for a new device to whoever is already in', async () => {
  expect(await (await fetch(`${base}/api/code`)).json()).toEqual({ code: running.access!.code });
});

it('tells no answer apart from a wrong answer', async () => {
  const nobody = await checkMeter('127.0.0.1:1').then(() => null, (e: unknown) => e);
  expect(unreachable(nobody)).toBe(true);
  expect(unreachable(new Error('geen antwoord'))).toBe(true);
  expect(unreachable(new Error('op dit adres zit geen P1-meter'))).toBe(false);
  expect(unreachable(new Error('status 403'))).toBe(false);
});
