import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { startWattf, type Running } from '../server/setup.ts';
import { TaskBox } from '../server/tasks.ts';
import { fitting, taskIn } from '../shared/tasks.ts';
import { HOUR } from '../shared/time.ts';
import { market, weather } from './helpers.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-tasks-'));
// a Wednesday
const NOW = Date.parse('2030-01-16T18:00:00+01:00');
const wish = (s: string, loose = false) => { const w = taskIn(s, NOW, loose); return w && typeof w === 'object' ? [w.texts.join('+'), w.from] : w; };

describe('what to remember', () => {
  it.each([
    ['Melk niet vergeten', 'Melk'], ['glansspoelmiddel niet vergeten.', 'Glansspoelmiddel'], ['Vergeet de melk niet', 'Melk'], ['vergeet niet om melk te kopen', 'Melk kopen'],
    ['Niet vergeten: melk', 'Melk'], ['We mogen de planten niet vergeten', 'Planten'], ['Herinner me aan de tandarts bellen', 'Tandarts bellen'], ['Hey WattF, onthoud stofzuigen', 'Stofzuigen'],
    ['melk en brood niet vergeten', 'Melk+Brood'], ['melk, eieren en brood niet vergeten', 'Melk+Eieren+Brood'], ['opa en oma bellen niet vergeten', 'Opa en oma bellen'], ['zet de tv uit niet vergeten', 'Zet de tv uit']
  ])('%s', (said, text) => { expect(wish(said)).toEqual([text, null]); });

  it('knows on which day it should show', () => {
    expect(['zaterdag stofzuigen niet vergeten', 'morgen de was niet vergeten', 'vergeet overmorgen de cadeautjes niet', 'vandaag melk niet vergeten', 'op 3 februari de auto wassen niet vergeten', 'niet vergeten: 2 januari kaartje sturen'].map((s) => wish(s)))
      .toEqual([['Stofzuigen', '2030-01-19'], ['Was', '2030-01-17'], ['Cadeautjes', '2030-01-18'], ['Melk', null], ['Auto wassen', '2030-02-03'], ['Kaartje sturen', '2031-01-02']]);
    // someone who means today says so
    expect(wish('woensdag melk niet vergeten')).toEqual(['Melk', '2030-01-23']);
    expect(wish('morgenavond luiers niet vergeten')).toEqual(['Vanavond luiers', '2030-01-17']);
  });
  it('does not guess a day it cannot count to', () => {
    for (const s of ['elke zaterdag stofzuigen niet vergeten', 'volgende week melk niet vergeten', 'over 3 dagen melk niet vergeten', '31 februari melk niet vergeten']) expect(wish(s), s).toBe('day');
  });
  it('takes a sentence that begins with a day only when it means nothing else', () => {
    expect([wish('zaterdag stofzuigen'), wish('zaterdag stofzuigen', true), wish('stofzuigen', true), wish('morgen wekker om 7 uur', true)]).toEqual([null, ['Stofzuigen', '2030-01-19'], null, null]);
  });
  it('leaves questions and empty wishes alone', () => {
    expect([wish('wat moet ik niet vergeten'), wish('is de melk niet vergeten?'), wish('vergeet het maar'), wish('vergeet dat niet'), wish('niet vergeten')]).toEqual([null, null, null, 'what', 'what']);
  });
  it('says when a time was named, because no signal follows', () => {
    expect(taskIn('om 5 uur oma bellen niet vergeten', NOW)).toMatchObject({ clock: true });
    expect(taskIn('melk niet vergeten', NOW)).toMatchObject({ clock: false });
  });
  it('keeps one row, whatever is on it', () => {
    expect([fitting([]), fitting(['Melk']), fitting(['Melk', 'Stofzuigen']), fitting(['Melk', 'Stofzuigen', 'Glansspoelmiddel']), fitting(['x'.repeat(80), 'Melk'])]).toEqual([0, 1, 2, 2, 1]);
  });
});

describe('the box', () => {
  it('remembers, only for the owner of the computer, and shows a task from its day until it is ticked', () => {
    const dir = folder(), box = new TaskBox(dir);
    box.add(['Melk'], null, NOW);
    box.add(['Stofzuigen'], '2030-01-19', NOW);
    expect(statSync(join(dir, 'taken.json')).mode & 0o777).toBe(0o600);
    const again = new TaskBox(dir), names = (now: number) => { const s = again.status(now); return [s.due.map((t) => t.text), s.later.map((t) => t.text)]; };
    expect(names(NOW)).toEqual([['Melk'], ['Stofzuigen']]);
    expect(names(NOW + 7 * 24 * HOUR)).toEqual([['Stofzuigen', 'Melk'], []]);
  });
  it('gives a moment to take a tick back', () => {
    const dir = folder(), box = new TaskBox(dir);
    box.add(['Melk', 'Brood'], null, NOW);
    box.tick(1, true, NOW);
    expect(box.status(NOW + 5000).due).toMatchObject([{ text: 'Brood', done: false }, { text: 'Melk', done: true }]);
    box.tick(1, false, NOW + 5000);
    box.tick(2, true, NOW + 5000);
    expect(box.status(NOW + 60_000).due).toMatchObject([{ text: 'Melk', done: false }]);
    // too late, and what is gone does not stay in the file
    box.tick(2, false, NOW + 60_000);
    box.add(['Thee'], null, NOW + 60_000);
    expect(box.status(NOW + 60_000).due.map((t) => [t.id, t.text])).toEqual([[3, 'Thee'], [1, 'Melk']]);
    expect(readFileSync(join(dir, 'taken.json'), 'utf8')).not.toContain('Brood');
  });
  it('has one task for what is said twice, and an end', () => {
    const box = new TaskBox(null);
    box.add(['Melk'], null, NOW);
    box.add(['melk'], '2030-01-19', NOW);
    expect(box.status(NOW)).toMatchObject({ due: [], later: [{ text: 'melk' }] });
    expect(Array.from({ length: 50 }, (_, i) => box.add([`Taak ${i}`], null, NOW)).filter(Boolean)).toHaveLength(49);
  });
});

describe('over the home network', () => {
  let running: Running, stop: () => Promise<void>, send: (method: string, path: string, body: unknown, headers?: Record<string, string>) => Promise<Response>;
  beforeEach(async () => {
    const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(NOW - 24 * HOUR, 72, () => ({})) };
    running = await startWattf({ dir: folder(), sources, clock: () => NOW, only: { location: { lat: 52, lon: 5 }, solarKwp: 0, devices: [] } });
    const server = createApp(running, folder());
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    send = (method, path, body, headers = {}) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method, headers, body: JSON.stringify(body) });
    stop = async () => { server.close(); server.closeAllConnections(); await running.stop(); };
  });
  afterEach(() => stop());
  const say = async (text: string) => ((await (await send('POST', '/api/ask', { text })).json()) as { say: string }).say;

  it('remembers what was asked, tells it again and lets it be ticked', async () => {
    expect(await say('melk niet vergeten')).toBe('Staat erbij.');
    expect(await say('zaterdag stofzuigen')).toBe('Staat erbij voor zaterdag 19 januari.');
    expect(await say('om 5 uur oma bellen niet vergeten')).toContain('geen seintje');
    expect(await say('wat moet ik niet vergeten?')).toBe('Niet vergeten: Om 5 uur oma bellen en Melk. Zaterdag 19 januari: Stofzuigen.');
    expect((await send('PUT', '/api/tasks', { id: 1, done: true })).status).toBe(200);
    expect(running.engine.state().tasks.due.find((t) => t.id === 1)?.done).toBe(true);
  });
  it('still answers questions, and refuses nonsense and websites', async () => {
    expect(await say('speel muziek')).toContain('Daar kan ik niet mee helpen');
    expect(await say('zaterdag mooi weer')).not.toContain('Staat erbij');
    expect(running.engine.state().tasks).toEqual({ due: [], later: [] });
    expect((await send('PUT', '/api/tasks', { id: 'x', done: true })).status).toBe(400);
    expect((await send('PUT', '/api/tasks', { id: 1, done: true }, { origin: 'https://elders.example' })).status).toBe(403);
  });
});
