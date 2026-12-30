import { mkdtempSync, statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { PointBox } from '../server/points.ts';
import { startWattf } from '../server/setup.ts';
import { chase, cheer, heldFor, weekStart } from '../shared/points.ts';
import { HOUR } from '../shared/time.ts';
import { market, weather } from './helpers.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-points-'));
// a Wednesday
const NOW = Date.parse('2030-01-16T18:00:00+01:00'), DAY = 24 * HOUR;
const HOUSE = ['Robin', 'Sam', 'Kim'];

describe('points for chores', () => {
  it('starts the week on Monday, also around the change of the clock', () => {
    expect(weekStart(NOW)).toBe(Date.parse('2030-01-14T00:00:00+01:00'));
    expect(weekStart(Date.parse('2030-01-14T00:00:00+01:00'))).toBe(Date.parse('2030-01-14T00:00:00+01:00'));
    expect(weekStart(Date.parse('2030-01-20T23:59:00+01:00'))).toBe(Date.parse('2030-01-14T00:00:00+01:00'));
    expect(weekStart(Date.parse('2030-03-31T12:00:00+02:00'))).toBe(Date.parse('2030-03-25T00:00:00+01:00'));
  });
  it('counts per week, and for the title over all weeks', () => {
    const dir = folder(), box = new PointBox(dir);
    expect(box.status(HOUSE, NOW)).toEqual({ names: HOUSE, week: HOUSE.map((name) => ({ name, count: 0 })), bins: HOUSE.map((name) => ({ name, count: 0 })), master: null, crowned: null, recent: [] });
    for (let i = 0; i < 5; i++) box.give('Sam', i % 2 ? 'back' : 'bin', NOW - 9 * DAY);
    box.give('Kim', 'bin', NOW - DAY);
    // the dishes do not count for the title
    for (let i = 0; i < 6; i++) box.give('Kim', 'dishes', NOW);
    const s = new PointBox(dir).status(HOUSE, NOW);
    expect(s).toMatchObject({ week: [{ name: 'Kim', count: 7 }, { name: 'Robin', count: 0 }, { name: 'Sam', count: 0 }], master: { name: 'Sam', count: 5 }, crowned: null });
    expect(s.recent.map((p) => p.id)).toEqual([12, 11, 10, 9, 8, 7, 6]);
    expect(statSync(join(dir, 'punten.json')).mode & 0o777).toBe(0o600);
  });
  it('gives the title from five points, and only takes it away from whoever is beaten', () => {
    const box = new PointBox(null), give = (name: string, times = 1) => { for (let i = 0; i < times; i++) box.give(name, 'bin', NOW); return box.status(HOUSE, NOW); };
    expect(give('Sam', 4)).toMatchObject({ master: null, crowned: null });
    expect(give('Sam')).toMatchObject({ master: { name: 'Sam', count: 5 }, crowned: { id: 5, beat: null } });
    expect(give('Sam').crowned).toBeNull();
    expect(give('Kim', 6)).toMatchObject({ master: { name: 'Sam' }, crowned: null });
    expect(give('Kim')).toMatchObject({ master: { name: 'Kim', count: 7 }, crowned: { id: 13, at: NOW, beat: 'Sam', first: true } });
    box.take(13);
    expect(box.status(HOUSE, NOW)).toMatchObject({ master: { name: 'Sam' }, crowned: null });
    // the number of a point that was taken back is never used again
    expect(give('Kim').crowned!.id).toBe(14);
    // the second time is no longer the first
    expect(give('Sam', 2).crowned).toMatchObject({ beat: 'Kim', first: true });
    expect(give('Kim', 2).crowned).toMatchObject({ beat: 'Sam', first: false });
  });
  it('builds up to the title, and keeps the master awake', () => {
    const box = new PointBox(null), says = (name: string, at = NOW) => { box.give(name, 'bin', at); const c = cheer(box.status(HOUSE, NOW), name, NOW); return `${c.title} ${c.text}`; };
    const old = NOW - 22 * DAY;
    expect([1, 2, 3, 4].map(() => says('Robin', old))).toEqual(['Punt voor Robin. Nog 4 punten en je bent klikomaster.', 'Punt voor Robin. Nog 3 punten en je bent klikomaster.', 'Je komt in de buurt, Robin. Nog 2 punten en je bent klikomaster.', 'Je bent er bijna, Robin. Nog 1 punt en je bent klikomaster.']);
    box.give('Robin', 'bin', old);
    expect(says('Robin')).toBe('Nog steeds klikomaster, Robin. Al 3 weken.');
    expect(says('Kim')).toBe('Punt voor Kim. Nog 6 punten en je verslaat Robin.');
    expect(says('Robin')).toBe('Nog steeds klikomaster, Robin. Al 3 weken. Kim staat 6 punten achter.');
    for (let i = 0; i < 4; i++) says('Kim');
    expect(says('Kim')).toBe('Je komt in de buurt, Kim. Nog 2 punten en je verslaat Robin.');
    expect(says('Kim')).toBe('Je bent er bijna, Kim. Nog 1 punt en Robin is verslagen.');
    expect(chase(box.status(HOUSE, NOW))).toBe('Kim heeft er net zoveel.');
    expect(says('Robin')).toBe('Pas op je titel, Robin. Kim heeft nog maar 1 punt achterstand.');
  });
  it.each([[6, ''], [7, 'Al een week.'], [27, 'Al 3 weken.'], [59, 'Al 8 weken.'], [60, 'Al 2 maanden.']])('counts %i days with the title', (days, text) => { expect(heldFor(NOW - days * DAY, NOW)).toBe(text); });
  it('gives one more for bringing the same bin out and in, as long as both points stand', () => {
    const box = new PointBox(null), now = () => box.status(HOUSE, NOW), count = (name: string) => now().week.find((w) => w.name === name)!.count;
    box.give('Sam', 'bin', NOW, '2030-01-16');
    box.give('Kim', 'back', NOW, '2030-01-16');
    box.give('Kim', 'back', NOW, '2030-01-17');
    expect([count('Sam'), count('Kim')]).toEqual([1, 2]);
    box.give('Sam', 'back', NOW, '2030-01-16');
    expect(count('Sam')).toBe(3);
    expect(now().recent[0]).toMatchObject({ id: 4, bonus: true });
    // a second one for the same bin brings no second bonus
    box.give('Sam', 'back', NOW, '2030-01-16');
    expect(count('Sam')).toBe(4);
    box.give('Sam', 'bin', NOW);
    expect(now()).toMatchObject({ master: { name: 'Sam', count: 5 }, crowned: { beat: null } });
    box.take(1);
    expect(now()).toMatchObject({ master: null });
    expect(count('Sam')).toBe(3);
  });
  it('keeps the points with a corrected name, and leaves out who is gone', () => {
    const box = new PointBox(null);
    box.give('Sam', 'bin', NOW);
    box.renamed(['Robin', 'Sam'], ['Robin', 'Samuel']);
    expect(box.status(['Robin', 'Samuel'], NOW).recent).toMatchObject([{ name: 'Samuel' }]);
    box.renamed(['Robin', 'Samuel'], ['Robin']);
    expect(box.status(['Robin'], NOW)).toMatchObject({ recent: [] });
    expect(box.status(['Robin', 'Samuel'], NOW).recent).toHaveLength(1);
  });
});

it('gives points over the home network, only to the household', async () => {
  const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(NOW - DAY, 72, () => ({})) };
  const running = await startWattf({ dir: folder(), sources, clock: () => NOW, only: { location: { lat: 52, lon: 5 }, solarKwp: 0, devices: [] } });
  const server = createApp(running, folder());
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const put = async (path: string, body: unknown, headers: Record<string, string> = {}) => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method: 'PUT', headers, body: JSON.stringify(body) })).status;
  const wearers = (...names: string[]) => ({ wearers: names.map((name) => ({ name, shift: 0, settled: 0, told: null })) }), points = () => running.engine.state().points;
  try {
    expect(await put('/api/points', { name: 'Sam', chore: 'bin' })).toBe(404);
    expect(await put('/api/settings', wearers('Robin', 'Sam'))).toBe(200);
    expect(await put('/api/points', { name: 'Sam', chore: 'bin' })).toBe(200);
    expect(await put('/api/points', { name: 'Sam', chore: 'bin', day: 'morgen' })).toBe(400);
    expect(await put('/api/points', { remove: 1 }, { origin: 'https://elders.example' })).toBe(403);
    expect(await put('/api/settings', wearers('Robin', 'Kim'))).toBe(200);
    expect(points().recent).toMatchObject([{ name: 'Kim', chore: 'bin' }]);
    expect(await put('/api/points', { remove: 1 })).toBe(200);
    expect(points().recent).toEqual([]);
  } finally {
    server.close(); server.closeAllConnections(); await running.stop();
  }
});
