import type { House, Tank } from '../../shared/heat.ts';
import type { WeatherHour } from '../../shared/types.ts';
import { HOUR, startOfDay } from '../../shared/time.ts';
import type { MarketSlot } from '../../shared/tariff.ts';
import { energyTax, yearOf } from '../../shared/tariff.ts';

/** A made-up household. None of these numbers were measured in a real home. */

// Electricity use per hour of the day in kW, without heating
const BASE = [0.2, 0.2, 0.2, 0.2, 0.2, 0.25, 0.4, 0.6, 0.5, 0.35, 0.3, 0.3, 0.35, 0.3, 0.3, 0.35, 0.5, 0.9, 0.9, 0.7, 0.6, 0.5, 0.4, 0.3];
const SUNNY = [0, 0, 0, 0, 0, 0, 0.1, 0.4, 1.1, 2.2, 3.4, 4.3, 4.8, 4.7, 4.0, 2.9, 1.6, 0.6, 0.1, 0, 0, 0, 0, 0];

export const DEMO_KWP = 5;
export const PERFORMANCE = 0.85;

/** Expected use of a household without its own measurements: a daily pattern plus heating when it is cold. */
export const typicalUse = (hour: number, outside: number) => BASE[Math.floor(hour) % 24]! + heating(outside);
/** The same without heating. */
export const typicalPower = (hour: number) => BASE[Math.floor(hour) % 24]!;
/** How the imagined household keeps its heat, the same as in research/simulate.ts. */
export const IMAGINED: { tank: Tank; house: House; draw: (hour: number) => number } = {
  tank: { litres: 200, target: 50, reserve: 0.4, power: 1.8, tau: 110 },
  house: { loss: 0.16, mass: 10, gains: 0.35, windows: 3, water: 35, power: 2.4 },
  // 6.5 kWh of hot water a day, most of it in the morning
  draw: (hour) => 6.5 * [0, 0, 0, 0, 0, 0, 0.1, 0.27, 0.13, 0.03, 0.02, 0.02, 0.04, 0.02, 0.01, 0.01, 0.02, 0.05, 0.08, 0.05, 0.03, 0.08, 0.04, 0][Math.floor(hour) % 24]!
};
export const heating = (outside: number) => Math.min(2.5, Math.max(0.1, (16 - outside) * 0.085));

export interface HouseState {
  hour: number;
  /** kW */
  use: number;
  sun: number;
  heat: number;
  outside: number;
  inside: number;
  water: number;
  airco: boolean;
  rooms: { name: string; lamps: number; on: boolean; since: number | null }[];
  tv: boolean;
  ps5: boolean;
  dishwasher: 'Ready' | 'Run';
}

export function houseAt(hour: number, sky: { temperature: number; sun: number }): HouseState {
  const awake = hour >= 7 && hour < 23, evening = hour >= 17 && hour < 23, heat = heating(sky.temperature), cold = sky.temperature < 5;
  return {
    hour, heat, sun: sky.sun, use: BASE[Math.floor(hour) % 24]! + heat, outside: sky.temperature,
    inside: cold ? 19 : sky.temperature > 14 ? 21 : 19.5, water: cold ? 47 : 49, airco: false,
    rooms: [
      { name: 'Kamer A', lamps: 4, on: awake, since: awake ? 7 : null },
      { name: 'Kamer B', lamps: 4, on: awake, since: awake ? 7 : null },
      { name: 'Woonkamer', lamps: 5, on: evening, since: evening ? 17 : null }
    ],
    tv: hour >= 20 && hour < 23, ps5: false, dishwasher: 'Ready'
  };
}

/** Example days, to see the screen in situations that are rare in real life. Prices are made up. */
export interface ExampleDay { label: string; hour: number; temperature: number; code: number; sun: number; wind: number; prices: number[]; next: { sun: number; temperature: number; prices: number[] } }

const NORMAL = [0.27, 0.26, 0.25, 0.25, 0.26, 0.28, 0.33, 0.38, 0.37, 0.32, 0.27, 0.23, 0.21, 0.2, 0.22, 0.26, 0.32, 0.42, 0.45, 0.43, 0.37, 0.32, 0.29, 0.27];
const DEAR = [0.38, 0.37, 0.36, 0.36, 0.38, 0.46, 0.62, 0.84, 0.88, 0.76, 0.68, 0.64, 0.62, 0.63, 0.69, 0.82, 1.02, 1.18, 1.15, 0.94, 0.72, 0.58, 0.49, 0.43];
const SUNPRICE = [0.24, 0.23, 0.23, 0.23, 0.24, 0.26, 0.29, 0.28, 0.22, 0.16, 0.11, 0.09, 0.07, 0.06, 0.08, 0.12, 0.19, 0.27, 0.34, 0.36, 0.33, 0.29, 0.26, 0.25];

export const EXAMPLES: Record<string, ExampleDay> = {
  gewoon: { label: 'Gewone dag', hour: 8.5, temperature: 8, code: 3, sun: 0.25, wind: 18, prices: NORMAL, next: { sun: 0.9, temperature: 13, prices: SUNPRICE } },
  mist: { label: 'Koud en mistig', hour: 17.5, temperature: 1, code: 45, sun: 0.04, wind: 3, prices: DEAR, next: { sun: 0.3, temperature: 6, prices: NORMAL } },
  zon: { label: 'Veel zon', hour: 13, temperature: 17, code: 0, sun: 1, wind: 8, prices: SUNPRICE, next: { sun: 0.3, temperature: 11, prices: NORMAL } }
};

export const exampleSun = (day: ExampleDay, hour: number) => SUNNY[Math.floor(hour) % 24]! * day.sun;

export function exampleWeather(day: ExampleDay, midnight: number): WeatherHour[] {
  return Array.from({ length: 48 }, (_, i) => {
    const d = i < 24 ? day : { ...day, ...day.next }, h = i % 24;
    return { start: midnight + i * HOUR, temperature: d.temperature, radiation: (SUNNY[h]! * d.sun * 1000) / (DEMO_KWP * PERFORMANCE), wind: day.wind, code: day.code, isDay: SUNNY[h]! > 0 };
  });
}

/** Example amounts are what a household pays, so work back to a market price that gives exactly that amount. */
export function exampleMarket(day: ExampleDay, midnight: number, now: number, markup: number): MarketSlot[] {
  const tax = energyTax(yearOf(midnight)), tomorrow = now >= midnight + 13 * HOUR;
  return Array.from({ length: 48 }, (_, i) => ({
    start: midnight + i * HOUR, end: midnight + (i + 1) * HOUR, known: i < 24 || tomorrow,
    market: (i < 24 ? day.prices : day.next.prices)[i % 24]! - tax - markup
  }));
}

/** Example days lie in summer time without daylight saving changes and after the end of netting. */
export const exampleMidnight = () => startOfDay(Date.UTC(2027, 3, 14, 12));
