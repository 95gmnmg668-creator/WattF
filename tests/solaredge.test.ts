import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { interval, pairSolaredge, parsePower, solaredgeCloud } from '../server/adapters/solaredge-cloud.ts';
import { History } from '../server/history.ts';
import { linkSolar, startMeter } from '../server/meter.ts';
import { problemIn } from '../server/problem.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { fileTokens, memoryTokens } from '../server/tokens.ts';
import { HOUR, localDate, startOfDay } from '../shared/time.ts';
import { details, status } from '../web/src/deviceText.ts';
import { market, weather } from './helpers.ts';
import { solarToken, startSolaredge } from './solaredge.ts';

const MINUTE = 60_000, at = (text: string) => Date.parse(text);
const NOON = at('2026-06-10T10:02:00Z');
const later = (now: number) => { vi.useFakeTimers({ toFake: ['Date'], now }); };

let edge: Awaited<ReturnType<typeof startSolaredge>>, link: URL;
beforeEach(async () => {
  edge = await startSolaredge();
  vi.spyOn(console, 'log').mockImplementation((text: string) => { link = new URL(text.split('\n')[1]!); });
});
afterEach(async () => { vi.restoreAllMocks(); vi.useRealTimers(); await edge.close(); });

const never = () => new Promise<string>(() => {});
const paste = (query: string) => async () => `http://localhost:8765/callback?${query}`;
const panels = (tokens = memoryTokens({ solaredge: solarToken() })) => solaredgeCloud({ ...edge.options, site: '123' }, tokens);
const asked = () => edge.requests.filter((r) => r.startsWith('GET')).length;

describe('login at SolarEdge', () => {
  it('goes on by itself once the browser is back', async () => {
    const tokens = memoryTokens(), site = pairSolaredge(edge.options, tokens, never);
    await vi.waitFor(async () => expect((await fetch('http://127.0.0.1:8765/callback?code=code-1&site_id=123')).status).toBe(200));
    expect(await site).toBe('123');
    expect(tokens.get('solaredge')).toMatchObject({ access: 'access-1', refresh: 'refresh-1' });
    expect(link.origin).toBe('https://connect.example');
    expect(link.searchParams.get('scope')).toBe('SITE_DATA');
    expect(link.href).not.toContain('geheim');
  });
  it('takes a pasted address, and explains what is wrong with one', async () => {
    const pasting = (query: string) => pairSolaredge(edge.options, memoryTokens(), paste(query));
    await expect(pasting('')).rejects.toThrow('geen code');
    await expect(pasting('code=code-1&site_id=../9')).rejects.toThrow('geen code');
    await expect(pasting('error=access_denied')).rejects.toThrow('geen toestemming');
    await expect(pasting('code=code-1&site_id=123&state=oud')).rejects.toThrow('eerdere poging');
    expect(edge.requests).toEqual([]);
    expect(await pasting('code=code-1&site_id=123')).toBe('123');
  });
  it('stores nothing when the secret is wrong', async () => {
    const tokens = memoryTokens();
    await expect(pairSolaredge({ ...edge.options, clientSecret: 'fout' }, tokens, paste('code=code-1&site_id=123'))).rejects.toThrow('Client Secret');
    expect(tokens.get('solaredge')).toBeUndefined();
  });
  it('tells what SolarEdge answered, without the secret or the code', async () => {
    const failed = await pairSolaredge({ ...edge.options, clientSecret: 'fout-geheim' }, memoryTokens(), paste('code=code-1&site_id=123')).catch((e: Error) => e.message);
    expect(failed).toContain('json 400, invalid_grant, … hoort niet bij …; formulier 400, invalid_request');
    expect(failed).not.toMatch(/fout-geheim|code-1/);
  });
  it('sends a form when SolarEdge refuses JSON, and remembers that', async () => {
    edge.wants = 'form';
    const tokens = memoryTokens();
    expect(await pairSolaredge(edge.options, tokens, paste('code=code-1&site_id=123'))).toBe('123');
    expect(edge.requests).toHaveLength(2);
    tokens.set('solaredge', { ...tokens.get('solaredge')!, expires: 0 });
    later(NOON);
    await panels(tokens).read();
    expect(edge.requests.filter((r) => r.startsWith('POST'))).toHaveLength(3);
  });
});

describe('reading the panels', () => {
  it('says what they gave in the last whole quarter, and never that this is now', async () => {
    later(NOON);
    const report = await panels().read();
    // the quarter until 12:00 ended two minutes ago, so it may still change
    expect(report).toMatchObject({ activity: 'running', upTo: at('2026-06-10T09:45:00Z'), power: { value: 1200, quality: 'measured' } });
    expect(report.today).toBeCloseTo(report.quarters!.filter((q) => q.start >= startOfDay(NOON) && q.kwh > 0).length * 0.3, 6);
    expect(report.quarters![0]!.start).toBe(startOfDay(NOON, -1));
    expect(edge.requests.every((r) => r === 'POST /oauth2/token' || r === 'GET /sites/123/power')).toBe(true);
  });
  it('knows that the night gives nothing, but not why it is silent by day', async () => {
    later(NOON);
    edge.watts = () => null;
    const report = await panels().read();
    expect(report.power).toBeUndefined();
    expect(report.today).toBeUndefined();
    expect(report.quarters!.some((q) => q.start === startOfDay(NOON))).toBe(true);
    expect(report.quarters!.some((q) => q.start === at('2026-06-10T08:00:00Z'))).toBe(false);
  });
  it('stops saying what they give when SolarEdge has heard nothing for hours', async () => {
    later(NOON);
    edge.watts = (t) => (t < at('2026-06-10T07:00:00Z') ? 500 : null);
    const report = await panels().read();
    expect(report).toMatchObject({ activity: 'unknown', upTo: at('2026-06-10T07:00:00Z') });
    expect(report.power).toBeUndefined();
  });
  it('fills in what SolarEdge hears later', async () => {
    later(NOON);
    const adapter = panels(), gap = at('2026-06-10T08:00:00Z'), usual = edge.watts;
    edge.watts = (t) => (t === gap ? null : usual(t));
    expect((await adapter.read()).quarters!.some((q) => q.start === gap)).toBe(false);
    edge.watts = usual;
    later(NOON + 30 * MINUTE);
    expect((await adapter.read()).quarters!.find((q) => q.start === gap)?.kwh).toBeCloseTo(0.3);
  });
  it('understands other units and refuses what it does not know', () => {
    const value = { timestamp: '2026-06-10T10:00:00+02:00', value: 1.5 };
    expect([...parsePower({ unit: 'kW', values: [value] })]).toEqual([[at('2026-06-10T08:00:00Z'), 1500]]);
    expect(() => parsePower({ unit: 'BTU', values: [value] })).toThrow();
  });
});

describe('the requests of a month', () => {
  /** Reads every five minutes for whole days, as WattF does. */
  const perDay = async (from: number, days = 2) => {
    const adapter = panels(), counts: number[] = [];
    for (let d = 0; d < days; d++) {
      const before = asked();
      for (let t = startOfDay(from, d); t < startOfDay(from, d + 1); t += 5 * MINUTE) { later(t); await adapter.read(); }
      counts.push(asked() - before);
    }
    return counts;
  };
  it('lasts through the longest days', async () => {
    const [, usual] = await perDay(at('2026-06-20T10:00:00Z'));
    expect(usual! * 31).toBeLessThan(1950);
    expect(usual).toBeGreaterThan(40);
  });
  it('is hardly used in winter, and not at night', async () => {
    const [, usual] = await perDay(at('2026-12-20T10:00:00Z'));
    expect(usual).toBeLessThan(42);
    expect(interval(at('2026-12-20T10:00:00Z'))).toBe(15 * MINUTE);
  });
  it('gives zero after dark', async () => {
    later(at('2026-12-20T20:00:00Z'));
    const report = await panels().read();
    expect(report.power).toEqual({ value: 0, quality: 'estimated' });
    expect(report.upTo).toBeUndefined();
  });
  it('stays silent for an hour when the month is used up, and then tries again', async () => {
    later(NOON);
    const adapter = panels();
    Object.assign(edge, { status: 429, headers: { 'x-ratelimit-remaining-minute': '9' } });
    expect(problemIn(await adapter.read().catch((e: unknown) => e))).toMatch(/deze maand/);
    edge.status = 200;
    later(NOON + 50 * MINUTE);
    await expect(adapter.read()).rejects.toThrow('maandlimiet');
    expect(asked()).toBe(1);
    later(NOON + 61 * MINUTE);
    expect(await adapter.read()).toMatchObject({ activity: 'running' });
  });
  it('does not spend requests on an answer it cannot read', async () => {
    later(NOON);
    const adapter = panels();
    edge.body = { iets: 'anders' };
    for (let m = 0; m < 15; m += 5) { later(NOON + m * MINUTE); await expect(adapter.read()).rejects.toThrow(); }
    expect(asked()).toBe(1);
  });
});

describe('keeping the link', () => {
  it('keeps the new login each time, also when SolarEdge withdraws the access early', async () => {
    const tokens = memoryTokens({ solaredge: solarToken() }), adapter = panels(tokens);
    later(NOON);
    await adapter.read();
    expect(tokens.get('solaredge')).toMatchObject({ refresh: 'refresh-1' });
    tokens.set('solaredge', { ...tokens.get('solaredge')!, access: 'ingetrokken' });
    later(NOON + 20 * MINUTE);
    await expect(adapter.read()).rejects.toThrow('401');
    later(NOON + 26 * MINUTE);
    expect(await adapter.read()).toMatchObject({ activity: 'running' });
    expect(tokens.get('solaredge')).toMatchObject({ access: 'access-2', refresh: 'refresh-2' });
  });
  it('asks once with a refused login and then says to link again', async () => {
    const adapter = panels(memoryTokens({ solaredge: { access: '', refresh: 'verlopen', expires: 0 } }));
    for (const m of [0, 6, 12]) {
      later(NOON + m * MINUTE);
      expect(problemIn(await adapter.read().catch((e: unknown) => e))).toMatch(/Koppel het apparaat opnieuw/);
    }
    // once in each of the two forms, and never again
    expect(edge.requests).toEqual(['POST /oauth2/token', 'POST /oauth2/token']);
  });
});

it('puts the sun in the right quarter, whichever tells first', () => {
  const history = new History(mkdtempSync(join(tmpdir(), 'wattf-sun-'))), start = at('2026-06-10T08:00:00Z');
  const meter = (minutes: number, imported: number) => history.add({ at: start + minutes * MINUTE, imported, exported: 0, sun: null });
  meter(0, 10);
  meter(15, 11);
  history.shine([{ start, kwh: 0.3 }, { start: start + 15 * MINUTE, kwh: 0.4 }]);
  meter(30, 12);
  // a quarter that the meter never told about is not made up
  history.shine([{ start: start - HOUR, kwh: 0.2 }, { start, kwh: 0.35 }, { start: start + 15 * MINUTE, kwh: 0.4 }]);
  expect(history.quarters(localDate(start)).map((q) => q.sun)).toEqual([0.35, 0.4]);
});

it('shows the panels next to the meter, without a guess about now', async () => {
  const home = await startFakeHome(() => houseAt(12, { temperature: 18, sun: 1 })), dir = mkdtempSync(join(tmpdir(), 'wattf-solar-'));
  later(NOON);
  const { base, connect } = edge.options, { solar, report } = await linkSolar(edge.options, dir, paste('code=code-1&site_id=123'));
  expect(report.today).toBeGreaterThan(0);
  expect(fileTokens(join(dir, 'tokens.json')).get('solaredge')).toBeDefined();
  const sources = { market: async (from: number, to: number) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }), weather: async () => weather(startOfDay(NOON, -14), 17 * 24) };
  const running = await startMeter((home.config.devices[0]!.link as { host: string }).host, { dir, sources, solar: { ...solar, base, connect } });
  try {
    await running.engine.hub.poll(true);
    const state = running.engine.state(), device = state.devices.find((d) => d.kind === 'solar')!, shown = new Map(details(device, state));
    expect(status(device)).toBe('Rond 11:45');
    expect(shown.get('Leverde')).toBe('Gemiddeld 1,2 kW van 11:30 tot 11:45');
    expect(shown.get('Vandaag opgewekt')).toMatch(/kWh tot 11:45$/);
    expect(state.use).toBeNull();
    expect(new Map(details(state.devices.find((d) => d.kind === 'grid')!, state)).get('Verbruik in huis')).toMatch(/komt later/);
    expect(JSON.stringify(state)).not.toContain('quarters');
  } finally {
    await running.stop();
    await home.close();
  }
});
