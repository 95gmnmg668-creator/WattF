import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { appointmentsIn, CalendarBox } from '../server/calendar.ts';
import { startWattf, type Running } from '../server/setup.ts';
import { HOUR } from '../shared/time.ts';
import { market, weather } from './helpers.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-calendar-'));
// a Wednesday in winter, 12:30 in the Netherlands. The people and appointments do not exist
const NOW = Date.parse('2026-01-14T12:30:00+01:00'), DAY = 24 * HOUR;
const week = { tijden: '2026-01-14T14:00:00+01:00\n2026-01-15T00:00:00+01:00\n2026-01-16T09:15:00+01:00', titels: 'Kapper Robin\nVerjaardag Kim\nTandarts Sam' };

describe('what the phone sends', () => {
  it('reads a time and a title from every line, and leaves out what lasts all day', () => {
    const list = [{ start: Date.parse('2026-01-14T13:00:00Z'), title: 'Kapper Robin' }, { start: Date.parse('2026-01-16T08:15:00Z'), title: 'Tandarts Sam' }];
    expect(appointmentsIn(week)).toEqual(list);
    expect(appointmentsIn({ tijden: week.tijden.split('\n'), titels: week.titels.split('\n') })).toEqual(list);
    expect(appointmentsIn({ tijden: '2026-07-01T09:00:00+0200', titels: 'Yoga' })).toEqual([{ start: Date.parse('2026-07-01T07:00:00Z'), title: 'Yoga' }]);
  });
  it('takes nothing at all for an empty week', () => { expect(appointmentsIn({ tijden: '', titels: '' })).toEqual([]); });
  it('refuses a list it cannot trust, and does not repeat what is in it', () => {
    for (const body of [null, {}, { tijden: week.tijden }, { ...week, titels: 'Kapper Robin' }, { tijden: '14 jan 2026 om 14:00', titels: 'Kapper Robin' }, { tijden: '2026-01-14', titels: 'Kapper Robin' }, { tijden: '2026-01-14T25:00:00+01:00', titels: 'Kapper Robin' }]) {
      const said = appointmentsIn(body);
      expect(said, JSON.stringify(body)).toBeTypeOf('string');
      expect(said).not.toContain('Robin');
    }
  });
});

describe('the calendar box', () => {
  it('replaces the whole list and erases what has begun', () => {
    const dir = folder(), box = new CalendarBox(dir), saved = () => readFileSync(join(dir, 'agenda.json'), 'utf8');
    box.link();
    expect(box.deliver(week, NOW)).toBe(2);
    expect(statSync(join(dir, 'agenda.json')).mode & 0o777).toBe(0o600);
    expect(box.appointments(NOW + 2 * HOUR).map((a) => a.title)).toEqual(['Tandarts Sam']);
    expect(saved()).not.toContain('Kapper');
    expect(box.deliver({ tijden: '', titels: '' }, NOW + 3 * HOUR)).toBe(0);
    expect(saved()).not.toContain('Tandarts');
  });
  it('keeps the last good list when a delivery is wrong, and says so', () => {
    const box = new CalendarBox(folder());
    box.link();
    box.deliver(week, NOW);
    expect(box.deliver({ ...week, titels: '' }, NOW + HOUR)).toBeTypeOf('string');
    expect(box.status(NOW + HOUR)).toMatchObject({ at: NOW, count: 2, problem: 'Het aantal tijden en titels verschilt.' });
    box.deliver(week, NOW + HOUR);
    expect(box.status(NOW + HOUR).problem).toBeNull();
  });
  it('knows how old the list is, also after a restart', () => {
    const dir = folder(), box = new CalendarBox(dir), key = box.link();
    box.deliver(week, NOW);
    const later = new CalendarBox(dir);
    expect(later.knows(key)).toBe(true);
    expect([25 * HOUR, 27 * HOUR, 7 * DAY + HOUR].map((ms) => later.status(NOW + ms).age)).toEqual(['fresh', 'old', 'expired']);
  });
  it('lets only the newest key in, and forgets everything when unlinked', () => {
    const dir = folder(), box = new CalendarBox(dir), old = box.link(), key = box.link();
    expect([box.knows(old), box.knows(key), box.knows('')]).toEqual([false, true, false]);
    expect(readFileSync(join(dir, 'agenda.json'), 'utf8')).not.toContain(key);
    box.deliver(week, NOW);
    box.unlink();
    expect(box.knows(key)).toBe(false);
    expect(readFileSync(join(dir, 'agenda.json'), 'utf8')).toBe('null');
    expect(new CalendarBox(dir).status(NOW)).toEqual({ linked: false, at: null, count: 0, age: 'fresh', problem: null });
  });
});

describe('over the home network', () => {
  let running: Running, stop: () => Promise<void>, base: string;
  beforeEach(async () => {
    const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(NOW - DAY, 72, () => ({ rain: 2, code: 61 })) };
    running = await startWattf({ dir: folder(), sources, clock: () => NOW, only: { location: { lat: 52, lon: 5 }, solarKwp: 0, devices: [] } });
    const server = createApp(running, folder());
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    stop = async () => { server.close(); server.closeAllConnections(); await running.stop(); };
  });
  afterEach(() => stop());
  const send = (path: string, body: unknown, method = 'POST', headers = {}) => fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const link = async () => ((await (await send('/api/agenda', { link: true }, 'PUT')).json()) as { path: string }).path;

  it('puts what the phone sent on the screen, with the tip for the way there', async () => {
    const path = await link(), res = await send(path, week);
    expect(await res.json()).toEqual({ afspraken: 2 });
    const state = running.engine.state();
    expect(state.agenda.map((r) => r.text)).toEqual(['Om 14:00: Kapper Robin.']);
    expect(state.calendar).toMatchObject({ linked: true, at: NOW, count: 2 });
    expect(JSON.stringify(state)).not.toContain('Tandarts');
  });
  it('opens nothing else with the key of the phone', async () => {
    const path = await link(), key = path.split('/').at(-1)!;
    expect((await fetch(base + path)).status).toBe(404);
    expect((await send(path, week, 'PUT')).status).toBe(404);
    expect(running.access!.knows(key)).toBe(false);
  });
  it('refuses a wrong key, a website and a list that is far too long', async () => {
    const path = await link();
    expect((await send('/api/agenda/verzonnen', week)).status).toBe(403);
    expect((await send(path, week, 'POST', { origin: 'https://elders.example' })).status).toBe(403);
    expect((await send(path, { tijden: 'x'.repeat(30_000), titels: '' })).status).toBe(400);
    expect(running.engine.state().calendar?.problem).toContain('komende 7 dagen');
    expect((await send(path, 'geen json')).status).toBe(400);
    expect(running.engine.state().calendar).toMatchObject({ at: null, count: 0, problem: 'Kies JSON bij het versturen.' });
  });
});
