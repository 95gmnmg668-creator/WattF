import type { PriceSlot, Settings } from './types.ts';
import { localDate } from './time.ts';

export const VAT = 1.21;

export interface Contract {
  id: string;
  name: string;
  /** Supplier surcharge per kWh including VAT. */
  markup: (year: number) => number;
  /** Where the surcharge was found. */
  source: string;
}

const flat = (amount: number) => () => amount;

/**
 * Suppliers whose surcharge including VAT was publicly available on 22 December 2026.
 * ANWB was checked against ANWB's own all-in prices, the others come from a comparison site.
 */
export const CONTRACTS: Contract[] = [
  { id: 'anwb', name: 'ANWB Energie', markup: (year) => (year < 2027 ? 0.018 : 0.017), source: 'anwb.nl' },
  { id: 'zonneplan', name: 'Zonneplan', markup: flat(0.02), source: 'wve.nl' },
  { id: 'energiedirect', name: 'Energiedirect', markup: flat(0.0205), source: 'wve.nl' },
  { id: 'nextenergy', name: 'NextEnergy', markup: flat(0.021), source: 'wve.nl' },
  { id: 'easyenergy', name: 'easyEnergy', markup: flat(0.02178), source: 'wve.nl' },
  { id: 'essent', name: 'Essent', markup: flat(0.02528), source: 'wve.nl' }
];

/** Dutch energy tax on electricity per kWh including VAT, first bracket. For 2027: 8.80 cents without VAT, adopted by the Senate on 15 December 2026. */
export const energyTax = (year: number) => (year < 2027 ? 0.11085 : 0.10648);

/** Until 2027 power fed back is netted against power used, energy tax included. */
export const isNetting = (year: number) => year < 2027;

export const yearOf = (ms: number) => Number(localDate(ms).slice(0, 4));

export const findContract = (id: string) => CONTRACTS.find((c) => c.id === id);

export interface MarketSlot { start: number; end: number; market: number; known: boolean }

export function applyContract(slot: MarketSlot, settings: Settings): PriceSlot {
  const contract = findContract(settings.contract);
  if (!contract) return { ...slot, buy: settings.fixedBuy, sell: isNetting(yearOf(slot.start)) ? settings.fixedBuy : settings.fixedSell, known: true };
  const year = yearOf(slot.start), tax = energyTax(year);
  return { ...slot, buy: slot.market + contract.markup(year) + tax, sell: slot.market + (isNetting(year) ? tax : 0) };
}
