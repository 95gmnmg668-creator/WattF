import { z } from 'zod';
import { HOUR } from '../../shared/time.ts';
import { VAT, energyTax, findContract, yearOf, type MarketSlot } from '../../shared/tariff.ts';
import { getJson } from './http.ts';

const iso = (ms: number) => new Date(ms).toISOString();

const anwbSchema = z.object({
  data: z.array(z.object({ date: z.string(), values: z.object({ marktprijs: z.number().nullable(), allInPrijs: z.number().nullable() }) }))
});

/** Public but undocumented price service behind ANWB Energie's own tariff page. Whole cents per kWh including VAT. */
export async function fetchAnwb(from: number, to: number): Promise<{ start: number; market: number; allIn: number }[]> {
  // the service leaves the last hour of any range empty, so ask for one hour more
  const query = new URLSearchParams({ startDate: iso(from), endDate: iso(to + HOUR), interval: 'HOUR' });
  const body = anwbSchema.parse(await getJson(`https://api.anwb.nl/energy/energy-services/v2/tarieven/electricity?${query}`));
  return body.data.flatMap(({ date, values }) => {
    const start = Date.parse(date);
    return values.marktprijs == null || values.allInPrijs == null || start >= to ? [] : [{ start, market: values.marktprijs / 100, allIn: values.allInPrijs / 100 }];
  });
}

const chartsSchema = z.object({ unix_seconds: z.array(z.number()), price: z.array(z.number().nullable()), unit: z.string() });

/** Day-ahead prices from Energy-Charts (Fraunhofer ISE), CC BY 4.0 Bundesnetzagentur | SMARD.de. Quarter hours, averaged per hour. */
export async function fetchEnergyCharts(from: number, to: number): Promise<MarketSlot[]> {
  // the other two sources know the same prices, rounded to cents, so the screen does not wait long for this one
  const query = new URLSearchParams({ bzn: 'NL', start: String(from / 1000), end: String(to / 1000 - 1) });
  const body = chartsSchema.parse(await getJson(`https://api.energy-charts.info/price?${query}`, {}, 6_000));
  if (!/EUR\s*\/\s*MWh/.test(body.unit)) throw new Error(`onverwachte eenheid ${body.unit}`);
  const hours = new Map<number, number[]>();
  body.unix_seconds.forEach((s, i) => {
    const price = body.price[i], start = Math.floor((s * 1000) / HOUR) * HOUR;
    if (price != null && start >= from && start < to) hours.set(start, [...(hours.get(start) ?? []), price]);
  });
  return [...hours].sort(([a], [b]) => a - b)
    .map(([start, p]) => ({ start, end: start + HOUR, market: (p.reduce((n, x) => n + x, 0) / p.length / 1000) * VAT, known: true }));
}

const zeroSchema = z.object({ Prices: z.array(z.object({ readingDate: z.string(), price: z.number() })) });

/** Public price service of EnergyZero. Whole cents including VAT. */
export async function fetchEnergyZero(from: number, to: number): Promise<MarketSlot[]> {
  const query = new URLSearchParams({ fromDate: iso(from), tillDate: iso(to - 1), interval: '4', usageType: '1', inclBtw: 'true' });
  const body = zeroSchema.parse(await getJson(`https://api.energyzero.nl/v1/energyprices?${query}`));
  return body.Prices.map((p) => ({ start: Date.parse(p.readingDate), end: Date.parse(p.readingDate) + HOUR, market: p.price, known: true }));
}

export interface PriceResult { slots: MarketSlot[]; used: string[]; failed: string[]; /** Hours where the calculated price equals the all-in price that ANWB shows. */ checked: number; differs: number }

/**
 * Combines the sources. Exact exchange prices are preferred because ANWB and EnergyZero round to cents;
 * where ANWB disagrees by more than its rounding, ANWB's own price wins.
 */
export async function fetchMarket(from: number, to: number): Promise<PriceResult> {
  const [charts, anwb, zero] = await Promise.allSettled([fetchEnergyCharts(from, to), fetchAnwb(from, to), fetchEnergyZero(from, to)]);
  return combine(charts.status === 'fulfilled' ? charts.value : null, anwb.status === 'fulfilled' ? anwb.value : null, zero.status === 'fulfilled' ? zero.value : null);
}

export function combine(charts: MarketSlot[] | null, anwb: { start: number; market: number; allIn: number }[] | null, zero: MarketSlot[] | null): PriceResult {
  const slots = new Map<number, MarketSlot>();
  for (const s of zero ?? []) slots.set(s.start, s);
  let checked = 0, differs = 0;
  const own = findContract('anwb')!;
  for (const a of anwb ?? []) slots.set(a.start, { start: a.start, end: a.start + HOUR, market: a.market, known: true });
  const byStart = new Map((anwb ?? []).map((a) => [a.start, a]));
  for (const s of charts ?? []) {
    const a = byStart.get(s.start), year = yearOf(s.start);
    if (a) {
      const allIn = s.market + own.markup(year) + energyTax(year);
      if (Math.abs(allIn - a.allIn) > 0.0075) { differs++; continue; }
      checked++;
    }
    slots.set(s.start, s);
  }
  const names: [string, unknown][] = [['Energy-Charts', charts], ['ANWB Energie', anwb], ['EnergyZero', zero]];
  return {
    slots: [...slots.values()].sort((a, b) => a.start - b.start), checked, differs,
    used: names.filter(([, v]) => v).map(([n]) => n), failed: names.filter(([, v]) => !v).map(([n]) => n)
  };
}
