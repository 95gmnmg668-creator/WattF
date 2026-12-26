import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createApp } from '../server/app.ts';
import { complain } from '../server/complain.ts';
import { parseConfig } from '../server/config.ts';
import { clean, describe as inWords, Logbook, readLogbook, type Entry } from '../server/logbook.ts';
import { forClaude, report, weekOf } from '../server/logbook-report.ts';
import { startMeter } from '../server/meter.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import type { Command } from '../shared/types.ts';
import { HOUR } from '../shared/time.ts';
import { market } from './helpers.ts';

const MINUTE = 60_000, NOON = Date.UTC(2027, 0, 12, 11);
const silence = () => Object.assign(new Error('connect ECONNREFUSED 192.168.1.23:80'), { code: 'ECONNREFUSED' });
let dir: string, now: number, books: Logbook[];
const open = () => { const book = new Logbook(dir, () => now); books.push(book); return book; };
const all = () => readLogbook(dir);
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'wattf-log-')); now = NOON; books = []; });
afterEach(() => { for (const b of books) b.close(); });

describe('what goes into the logbook', () => {
  it.each([
    ['connect ECONNREFUSED 192.168.1.23:80', 'connect ECONNREFUSED [adres]'],
    ['getaddrinfo ENOTFOUND mijn-tv.fritz.box', 'getaddrinfo ENOTFOUND [adres]'],
    ['connect ETIMEDOUT fe80::1c2b:3a4d:5e6f:7081', 'connect ETIMEDOUT [adres]'],
    ['geen antwoord van a4:83:e7:00:11:22', 'geen antwoord van [adres]'],
    ['kan http://192.168.1.23:4780/assets/index-Ab.js:12:34 niet lezen', 'kan index-Ab.js:12:34 niet lezen'],
    ['at http://192.168.1.23:4780/assets/SolarSystem-BQnZhY3mA1.js:1:9', 'at SolarSystem-BQnZhY3mA1.js:1:9'],
    ["ENOSPC: no space left, open '/Users/robin/Downloads/WattF-main/data/meter/usage.json'", "ENOSPC: no space left, open 'usage.json'"],
    ['device (light) 3f2a9c10-1111-4222-8333-abcdefabcdef is unreachable', 'device (light) [id] is unreachable'],
    ['key aB3dE6gH9jK2mN5pQ8sT1vW4', 'key [id]'],
    ['robin@example.com is uitgelogd', '[adres] is uitgelogd'],
    [`Unexpected token 'h', "hallo Robin" is not valid JSON`, 'onleesbaar antwoord'],
    ['api.energyzero.nl gaf status 500', 'api.energyzero.nl gaf status 500'], ['om 12:30 weer aan', 'om 12:30 weer aan'], ['Daikin meldt nog steeds 48,5 graden', 'Daikin meldt nog steeds 48,5 graden']
  ])('says nothing about the home: %s', (text, safe) => expect(clean(text)).toBe(safe));

  it('keeps the place of a mistake in WattF, and never the answer itself', () => {
    expect(inWords(new TypeError('x is not a function'))).toMatch(/^x is not a function at .*logbook\.test\.ts:\d+/);
    expect(inWords(new TypeError('x'))).not.toContain(import.meta.dirname);
    expect(inWords(z.object({ report: z.object({ name: z.number() }) }).safeParse({ report: { name: 'Robin' } }).error)).toBe('onverwacht antwoord bij report.name');
  });
});

it('tells a hiccup from a device that is gone, and how long it was gone', () => {
  const book = open();
  book.knows(parseConfig({ devices: [{ id: 'p1', kind: 'grid', name: 'Meter' }, { id: 'tv-1', kind: 'tv', name: 'Kamer van Robin' }, { id: 'tv-2', kind: 'tv', name: 'Zolder' }] }));
  book.fails('tv-2', silence()); now += MINUTE; book.works('tv-2');
  for (let i = 0; i < 30; i++) { book.fails('p1', silence()); now += MINUTE; book.tick(); }
  book.works('p1');
  book.tick();
  expect(all()).toMatchObject([{ what: 'hiccup', about: 'tv 2', text: 'connect ECONNREFUSED [adres]' }, { what: 'hiccup', about: 'grid' }, { what: 'lost', about: 'grid' }, { what: 'back', about: 'grid', minutes: 30 }]);
  expect(JSON.stringify(all())).not.toMatch(/Robin|Zolder|192/);
});

it('does not count the time in which nobody asked', () => {
  const book = open();
  for (let i = 0; i < 5; i++) { book.fails('lights', silence()); now += MINUTE; }
  now += 9 * HOUR;
  book.works('lights');
  book.tick();
  expect(all().find((e) => e.what === 'back')!.minutes).toBe(4);
});

it('writes the same thing once an hour, with how often', () => {
  const book = open();
  for (let i = 0; i < 90; i++) { book.error('Metingen bewaren lukt niet', new Error('ENOSPC')); now += MINUTE; book.tick(); }
  book.close();
  const errors = all().filter((e) => e.what === 'error');
  expect(errors.length).toBeLessThanOrEqual(4);
  expect(errors.reduce((s, e) => s + (e.times ?? 1), 0)).toBe(90);
});

it('stays small, whatever happens', () => {
  const book = open();
  for (let i = 0; i < 3000; i++) book.error(`iets ${i}`, undefined);
  book.tick();
  expect(all()).toHaveLength(1001);
  expect(all().at(-1)!.what).toBe('full');
  book.close();
  // also after a restart on the same day
  const next = open();
  next.error('nog iets', undefined);
  next.tick();
  expect(all()).toHaveLength(1001);
});

it('clears away what is older than 90 days', () => {
  mkdirSync(join(dir, 'logboek'));
  for (const date of ['2026-10-01', '2026-10-20']) writeFileSync(join(dir, 'logboek', `${date}.jsonl`), '');
  open();
  expect(readdirSync(join(dir, 'logboek'))).toEqual(['2026-10-20.jsonl']);
});

it('sees that WattF stopped without warning, and since when', () => {
  const first = open();
  first.started(null);
  first.tick();
  mkdirSync(join(dir, 'history'));
  writeFileSync(join(dir, 'history', 'last.json'), JSON.stringify({ at: NOON + 10 * MINUTE }));
  appendFileSync(join(dir, 'logboek', '2027-01-12.jsonl'), '{"at":18');
  now += 40 * MINUTE;
  open().tick();
  expect(all().filter((e) => e.what === 'crash')).toMatchObject([{ minutes: 30 }]);
});

it('says nothing after a normal stop, and notices that the computer slept', () => {
  const first = open();
  first.close();
  const next = open();
  now += 3 * HOUR;
  next.tick();
  expect(all().map((e) => e.what)).toEqual(['stop', 'slept']);
  expect(all()[1]!.minutes).toBe(180);
});

it('a full disk does not stop WattF', () => {
  writeFileSync(join(dir, 'logboek'), 'geen map');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined), book = open();
  book.error('iets', undefined);
  expect(() => book.tick()).not.toThrow();
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});

it('sums it up', () => {
  const book = open(), command = (patch: Partial<Command>): Command => ({ id: 'x', device: 'lights', part: 'geheim', action: 'on', start: now, at: now - 400, expires: now, by: 'person', status: 'confirmed', ...patch });
  book.knows(parseConfig({ devices: [{ id: 'lights', kind: 'lights', name: 'x' }, { id: 'p1', kind: 'grid', name: 'x' }] }));
  book.started(NOON);
  for (let day = 0; day < 4; day++) {
    now = NOON + day * 24 * HOUR;
    book.tick();
    for (let i = 0; i < 10; i++) { book.fails('p1', silence()); now += MINUTE; }
    book.works('p1');
  }
  book.command(command({}));
  book.command(command({}));
  book.command(command({ status: 'failed', reason: 'De bridge antwoordt niet' }));
  book.close();
  const text = report(all(), 7, now);
  expect(text).toContain('Slimme meter: 4 keer weg, samen 40 min, vooral tussen');
  expect(text).toContain('Lampen: 2 van 3 gelukt');
  expect(text).toContain('1 keer: De bridge antwoordt niet');
  expect(text).not.toContain('geheim');
  expect(report([], 7)).toMatch(/niets/);
});

it('works in WattF itself: start, a silent device, its own errors, those of a screen, and stop', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), before = process.listenerCount('uncaughtExceptionMonitor');
  const running = await startMeter((home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, {
    dir, sources: { market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => { throw new Error('api.open-meteo.com gaf status 503'); } }
  });
  const server = createApp(running, dir);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const post = (body: unknown, headers = {}) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/oops`, { method: 'POST', headers, body: JSON.stringify(body) }).then((r) => r.status);
  expect(await post({ text: 'TypeError: a is undefined\nf@http://192.168.1.5:4780/assets/index-A.js:1:22' })).toBe(200);
  expect(await post({ text: 'x' }, { origin: 'http://elders.example' })).toBe(403);
  expect(await post({ text: 'x'.repeat(4001) })).toBe(400);
  complain('Opname bewaren lukt niet', new Error('ENOSPC'));
  server.closeAllConnections(); server.close();
  await home.close();
  await running.engine.hub.poll(true);
  await running.stop();
  complain('na het stoppen');
  const found = all();
  expect(found[0]!.what).toBe('start');
  expect(found.at(-1)!.what).toBe('stop');
  expect(found).toEqual(expect.arrayContaining([
    expect.objectContaining({ what: 'hiccup', about: 'weather', text: 'api.open-meteo.com gaf status 503' }), expect.objectContaining({ what: 'hiccup', about: 'grid' }),
    expect.objectContaining({ what: 'error', about: 'screen', text: 'TypeError: a is undefined\nf@index-A.js:1:22' }), expect.objectContaining({ what: 'error', about: 'wattf', text: 'Opname bewaren lukt niet: ENOSPC' })
  ]));
  expect(readdirSync(join(dir, 'logboek')).map((n) => readFileSync(join(dir, 'logboek', n), 'utf8')).join('')).not.toMatch(/127\.0\.0\.1|192\.168|na het stoppen/);
  expect(process.listenerCount('uncaughtExceptionMonitor')).toBe(before);
  warn.mockRestore();
});

describe('the last week on the screen', () => {
  const DAY = 24 * HOUR, devices = [{ about: 'boiler', name: 'Vat van Robin' }, { about: 'lights', name: 'Verlichting' }];
  const row = (w: ReturnType<typeof weekOf>, name: string) => w.rows.find((r) => r.name === name)!;
  const night = (day: number): Entry[] => [{ at: NOON - day * DAY - 9 * HOUR, what: 'lost', about: 'boiler', text: 'geen antwoord' }, { at: NOON - day * DAY - 8.5 * HOUR, what: 'back', about: 'boiler', minutes: 30 }];

  it('finds the pattern, on the right days, and keeps names out of what goes to Claude', () => {
    const all = [...night(5), ...night(3), ...night(1), { at: NOON - HOUR, what: 'command', about: 'lights', action: 'on', by: 'person', status: 'confirmed', times: 4, seconds: 0.4 } satisfies Entry], w = weekOf(all, devices, NOON - 20 * DAY, NOON);
    expect(row(w, 'Vat van Robin')).toEqual({ name: 'Vat van Robin', how: '3 keer weg, samen 2 uur', days: [false, true, false, true, false, true, false] });
    expect(row(w, 'Verlichting').how).toBe('4 van 4 gelukt');
    expect(w.title).toBe('Vat van Robin viel 3 keer weg.');
    expect(w.text).toMatch(/^Samen 2 uur, vooral tussen \d+ en \d+ uur\.$/);
    expect(w.copy).toContain('Boiler: 3 keer weg');
    expect(w.copy).toMatch(/12-01.* command lights on person confirmed 4x 0.4 s/);
    expect(w.copy).not.toContain('Robin');
  });
  it('marks every day of something that is still gone, and says that first', () => {
    const w = weekOf([{ at: NOON - 2 * DAY, what: 'lost', about: 'lights', text: 'x' }, ...night(5), ...night(4)], devices, NOON - 20 * DAY, NOON);
    expect(row(w, 'Verlichting').days).toEqual([false, false, false, false, true, true, true]);
    expect(w.title).toBe('Verlichting is nu weg.');
  });
  it('does not know how long it went on after a restart', () => {
    const w = weekOf([{ at: NOON - 2 * DAY, what: 'lost', about: 'lights' }, { at: NOON - 2 * DAY + HOUR, what: 'start', about: 'wattf' }], devices, NOON - 20 * DAY, NOON);
    expect(row(w, 'Verlichting').days).toEqual([false, false, false, false, true, false, false]);
  });
  it('says so when it has only just begun, and leaves those days open', () => {
    const w = weekOf([], devices, NOON - DAY, NOON);
    expect(row(w, 'WattF zelf').days).toEqual([null, null, null, null, null, false, false]);
    expect(w.title).toBe('Nog niets gezien dat misging.');
    expect(forClaude([], 30, NOON)).toMatch(/niets/);
  });
});
