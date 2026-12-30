import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { backText, binDaysIn, binNotice, binsBack, binText } from '../shared/bins.ts';
import { HOUR } from '../shared/time.ts';
import { createApp } from '../server/app.ts';
import { BinBox } from '../server/bins.ts';
import { startWattf, type Running } from '../server/setup.ts';
import { market, weather } from './helpers.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-bins-')), at = (iso: string) => Date.parse(iso);
// invented days, on weekdays that follow no real schedule
const LIST = '2030-01-14 restafval\n17-01-2030; GFT+E\n\n2030-01-14 papier en karton\n', DAYS = [{ date: '2030-01-14', kinds: ['rest', 'paper'] }, { date: '2030-01-17', kinds: ['gft'] }];
const NOW = at('2030-01-13T18:00:00+01:00');

describe('a pasted list', () => {
  it('reads dates written both ways, in order, and joins what goes on one day', () => {
    expect(binDaysIn(LIST)).toEqual(DAYS);
    expect(binDaysIn(LIST.split('\n').reverse().join('\r\n'))).toMatchObject([{ date: '2030-01-14' }, { date: '2030-01-17' }]);
  });
  it('refuses the whole list when one line is unclear, and names the line', () => {
    expect(binDaysIn('2030-01-14 PMD\nmaandag PMD')).toContain('Regel 2');
    expect(binDaysIn('2030-02-31 PMD')).toContain('regel 1 bestaat niet');
    expect(binDaysIn('2030-01-14 glas')).toContain('regel 1');
    expect(binDaysIn(' \n')).toBe('De lijst is leeg.');
  });
});

describe('the message', () => {
  const notice = (iso: string, out: string | null = null) => binNotice(binDaysIn(LIST) as never, out, at(iso))?.date ?? null;
  it('shows from 17:00 on the evening before until 9:00 on the day itself', () => {
    expect(['2030-01-13T16:59:00+01:00', '2030-01-13T17:00:00+01:00', '2030-01-14T08:59:00+01:00', '2030-01-14T09:00:00+01:00', '2030-01-14T18:00:00+01:00'].map((t) => notice(t))).toEqual([null, '2030-01-14', '2030-01-14', null, null]);
  });
  it('goes away for this collection only', () => {
    expect([notice('2030-01-13T18:00:00+01:00', '2030-01-14'), notice('2030-01-16T18:00:00+01:00', '2030-01-14')]).toEqual([null, '2030-01-17']);
  });
  it('is right on the evening before the clock changes', () => {
    expect(binNotice([{ date: '2030-03-31', kinds: ['pmd'] }], null, at('2030-03-30T23:30:00+01:00'))?.date).toBe('2030-03-31');
    expect(binNotice([{ date: '2030-10-28', kinds: ['pmd'] }], null, at('2030-10-27T23:30:00+01:00'))?.date).toBe('2030-10-28');
  });
  it('says what goes out and when', () => {
    expect(binText({ date: '2030-01-14', kinds: ['rest', 'paper'] }, NOW)).toEqual({ title: 'Zet de kliko’s met restafval en papier buiten.', text: 'Morgen worden ze geleegd' });
    expect(binText({ date: '2030-01-14', kinds: ['gft'] }, NOW + 13 * HOUR)).toEqual({ title: 'Zet de kliko met GFT buiten.', text: 'Vandaag wordt hij geleegd' });
  });
});

describe('bringing the bins back in', () => {
  const back = (iso: string, done: string | null = null) => binsBack(binDaysIn(LIST) as never, done, at(iso));
  it('asks from 15:00 on the day itself, and keeps asking', () => {
    expect(['2030-01-14T14:59:00+01:00', '2030-01-14T15:00:00+01:00', '2030-01-15T08:00:00+01:00'].map((t) => back(t)?.date ?? null)).toEqual([null, '2030-01-14', '2030-01-14']);
  });
  it('counts what is still outside together, and stops after a week', () => {
    expect(back('2030-01-17T15:00:00+01:00')).toEqual({ date: '2030-01-17', kinds: ['rest', 'paper', 'gft'] });
    expect(back('2030-01-17T15:00:00+01:00', '2030-01-14')?.kinds).toEqual(['gft']);
    expect(back('2030-01-18T08:00:00+01:00', '2030-01-17')).toBeNull();
    expect(back('2030-01-24T08:00:00+01:00')).toBeNull();
  });
  it('says what comes in and when it was emptied', () => {
    expect(backText(DAYS[1] as never, at('2030-01-17T16:00:00+01:00'))).toEqual({ title: 'Haal de kliko met GFT weer binnen.', text: 'Vandaag geleegd' });
    expect(backText(DAYS[0] as never, at('2030-01-15T16:00:00+01:00'))).toEqual({ title: 'Haal de kliko’s met restafval en papier weer binnen.', text: 'Gisteren geleegd' });
  });
});

describe('the box', () => {
  it('does not ask about what was emptied before the first list, or take back a newer answer', () => {
    const box = new BinBox(folder()), later = at('2030-01-16T12:00:00+01:00'), after = at('2030-01-17T18:00:00+01:00');
    box.replace(LIST, later);
    expect(box.status(later).back).toBeNull();
    expect(box.status(after).back?.kinds).toEqual(['gft']);
    // an evening on which another bin goes out
    const busy = new BinBox(folder()), evening = at('2030-01-16T18:00:00+01:00');
    busy.replace(LIST, NOW);
    expect(busy.status(evening)).toMatchObject({ notice: { date: '2030-01-17' }, back: null });
    busy.putOut('2030-01-17');
    expect(busy.status(evening).back?.date).toBe('2030-01-14');
    box.bringIn('2030-01-17');
    box.bringIn('2030-01-14');
    expect(box.status(after).back).toBeNull();
  });
  it('remembers the days and what is outside, only for the owner of the computer', () => {
    const dir = folder(), box = new BinBox(dir);
    expect(box.replace(LIST, NOW)).toBeNull();
    box.putOut('2030-01-14');
    expect(statSync(join(dir, 'kliko.json')).mode & 0o777).toBe(0o600);
    expect(new BinBox(dir).status(NOW)).toEqual({ count: 2, next: DAYS[0], until: '2030-01-17', notice: null, back: null });
    // the list has run out
    expect(new BinBox(dir).status(at('2030-01-18T08:00:00+01:00'))).toEqual({ count: 0, next: null, until: '2030-01-17', notice: null, back: { date: '2030-01-17', kinds: ['rest', 'paper', 'gft'] } });
  });
  it('keeps the old list when the new one is wrong or over', () => {
    const box = new BinBox(folder());
    box.replace(LIST, NOW);
    expect([box.replace('onzin', NOW), box.replace('2029-01-14 PMD', NOW)].every(Boolean)).toBe(true);
    expect(box.status(NOW).count).toBe(2);
  });
  it('forgets everything', () => {
    const dir = folder(), box = new BinBox(dir);
    box.replace(LIST, NOW);
    box.forget();
    expect(readFileSync(join(dir, 'kliko.json'), 'utf8')).not.toContain('2030');
    expect(box.status(NOW)).toEqual({ count: 0, next: null, until: null, notice: null, back: null });
  });
});

describe('over the home network', () => {
  let running: Running, stop: () => Promise<void>, put: (body: unknown, headers?: Record<string, string>) => Promise<Response>;
  beforeEach(async () => {
    const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(NOW - 24 * HOUR, 72, () => ({})) };
    running = await startWattf({ dir: folder(), sources, clock: () => NOW, only: { location: { lat: 52, lon: 5 }, solarKwp: 0, devices: [] } });
    const server = createApp(running, folder());
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    put = (body, headers = {}) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/bins`, { method: 'PUT', headers, body: JSON.stringify(body) });
    stop = async () => { server.close(); server.closeAllConnections(); await running.stop(); };
  });
  afterEach(() => stop());

  it('takes a list, shows the message and hides it after a tap', async () => {
    expect((await put({ list: LIST })).status).toBe(200);
    expect(running.engine.state().bins.notice).toEqual(DAYS[0]);
    expect((await put({ out: '2030-01-14' })).status).toBe(200);
    expect(running.engine.state().bins.notice).toBeNull();
    expect((await put({ in: '2030-01-14' })).status).toBe(200);
    expect((await put({ list: null })).status).toBe(200);
    expect(running.engine.state().bins.until).toBeNull();
  });
  it('says what is wrong, and refuses websites', async () => {
    const res = await put({ list: 'maandag PMD' });
    expect([res.status, ((await res.json()) as { error: string }).error]).toEqual([400, expect.stringContaining('Regel 1')]);
    expect((await put({ out: 'morgen' })).status).toBe(400);
    expect((await put({ in: 'morgen' })).status).toBe(400);
    expect((await put({ list: LIST }, { origin: 'https://elders.example' })).status).toBe(403);
  });
});
