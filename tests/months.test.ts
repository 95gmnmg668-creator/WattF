import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseHome, parseTank } from '../server/adapters/onecta.ts';
import { Months } from '../server/months.ts';
import type { Device, Report } from '../shared/types.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-months-'));
const pump = (at: number, months: Report['months']): Device => ({ id: 'heating', kind: 'heatpump', name: 'Verwarming', via: 'Daikin Onecta', availability: 'live', simulated: false, seen: at, problem: null, report: { months } });
/** 24 months, of which only these are known. */
const known = (of: Record<number, number>) => Array.from({ length: 24 }, (_, i) => of[i] ?? null);
const kept = (dir: string, m: Months) => { m.save(); return (JSON.parse(readFileSync(join(dir, 'months.json'), 'utf8')) as { devices: Record<string, unknown> }).devices; };
const DECEMBER = Date.UTC(2026, 11, 29, 12), JANUARY = Date.UTC(2027, 0, 5, 12);

describe('the use per month', () => {
  it('keeps last year after Daikin has forgotten it', () => {
    const dir = folder(), first = new Months(dir);
    first.add(pump(DECEMBER, { heating: known({ 10: 400, 11: 500, 22: 410, 23: 450 }), cooling: known({ 6: 12 }) }));
    first.save();
    const next = new Months(dir);
    next.add(pump(JANUARY, { heating: known({ 10: 410, 11: 480, 12: 70 }) }));
    expect(kept(dir, next)).toEqual({ heating: { heating: { '2025-11': 400, '2025-12': 500, '2026-11': 410, '2026-12': 480, '2027-01': 70 }, cooling: { '2025-07': 12 } } });
    expect(next.since('heating')).toBe('2025-07');
  });
  it('does not take an answer for another year around New Year', () => {
    const dir = folder(), m = new Months(dir), old = { heating: known({ 11: 500, 22: 410, 23: 480 }) };
    m.add(pump(DECEMBER, old));
    const before = JSON.stringify(kept(dir, m));
    // 00:20, while Daikin still speaks of the old year, and 23:40, when it may already speak of the new one
    m.add(pump(Date.UTC(2026, 11, 31, 23, 20), old));
    m.add(pump(Date.UTC(2026, 11, 31, 22, 40), { heating: known({ 10: 410, 11: 480 }) }));
    expect(JSON.stringify(kept(dir, m))).toBe(before);
  });
  it('does not lose a month to an unknown or to a zero, but does take a correction', () => {
    const dir = folder(), m = new Months(dir);
    m.add(pump(DECEMBER, { heating: known({ 10: 400, 11: 500, 22: 1007 }) }));
    m.add(pump(DECEMBER, { heating: known({ 11: 0, 22: 410 }) }));
    expect(kept(dir, m)).toEqual({ heating: { heating: { '2025-11': 400, '2025-12': 500, '2026-11': 410 } } });
  });
  it('knows nothing without a month with use', () => {
    const m = new Months(folder());
    m.add(pump(DECEMBER, undefined));
    m.add(pump(DECEMBER, { heating: known({ 3: 0 }) }));
    expect(m.since('heating')).toBeNull();
  });
  it('reads the 24 months of Daikin, and leaves out anything else', () => {
    const m = known({ 2: 228 }), account = (electrical: unknown) => [{ id: 'pomp', managementPoints: ['climateControl', 'domesticHotWaterTank'].map((managementPointType) => ({ managementPointType, consumptionData: { value: { electrical } } })) }];
    expect(parseHome(account({ unit: 'kWh', heating: { d: [], w: [], m }, cooling: { m: [1] } })).months).toEqual({ heating: m });
    expect(parseTank(account({ heating: { m }, cooling: { m } })).months).toEqual({ heating: m, cooling: m });
    for (const odd of [undefined, {}, { heating: { d: [] } }, 'nee']) expect(parseHome(account(odd))).not.toHaveProperty('months');
  });
});
