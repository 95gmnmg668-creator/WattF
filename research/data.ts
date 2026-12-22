import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { VAT, energyTax } from '../shared/tariff.ts';
import { localDate, localHour } from '../shared/time.ts';

/**
 * Real hours for the Netherlands. Prices: Energy-Charts (Bundesnetzagentur | SMARD.de), CC BY 4.0.
 * Weather: ERA5 by Copernicus through Open-Meteo, CC BY 4.0, one grid point in the middle of the country.
 */
export interface Row { start: number; market: number; outside: number; radiation: number; hour: number; date: string; weekday: number }

export const rows: Row[] = gunzipSync(readFileSync(new URL('hours.csv.gz', import.meta.url))).toString().trim().split('\n').slice(1).map((line) => {
  const [start, market, outside, radiation] = line.split(',').map(Number) as [number, number, number, number], ms = start * 1000, date = localDate(ms);
  return { start: ms, market: market / 1000, outside, radiation, hour: Math.floor(localHour(ms)), date, weekday: new Date(date + 'T12:00:00Z').getUTCDay() };
});

export interface Rules { netting: boolean; markup: number; tax: number; sellVat: boolean; fixed?: { buy: number; sell: number } }
export const RULES_2027: Rules = { netting: false, markup: 0.017, tax: energyTax(2027), sellVat: true };
export const RULES_2026: Rules = { netting: true, markup: 0.018, tax: energyTax(2026), sellVat: true };

export function pricesOf(row: Row, rules: Rules): { buy: number; sell: number } {
  if (rules.fixed) return rules.fixed;
  const market = row.market * VAT;
  return { buy: market + rules.markup + rules.tax, sell: (rules.sellVat ? market : row.market) + (rules.netting ? rules.tax : 0) };
}

/** The last full year in the file unless a calendar year is given. */
export function period(year?: number): Row[] {
  if (year) return rows.filter((r) => r.date.startsWith(String(year)));
  return rows.filter((r) => r.date >= '2025-12-17' && r.date < '2026-12-17');
}
