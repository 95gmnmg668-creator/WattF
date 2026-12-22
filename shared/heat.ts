import type { Store } from './store.ts';

/** Heat delivered per kWh of power for an average air-to-water heat pump, by outside air and water temperature. */
export function heatPumpCop(outside: number, water: number): number {
  const air = [-7, 0, 7, 15, 21], at35 = [3.05, 3.59, 4.13, 4.6, 4.99], at55 = [2.22, 2.62, 3.01, 3.35, 3.63];
  const x = Math.max(air[0]!, Math.min(air[4]!, outside)), i = Math.min(3, Math.max(0, air.findIndex((a) => a >= x) - 1));
  const part = (x - air[i]!) / (air[i + 1]! - air[i]!), line = (row: number[]) => row[i]! + (row[i + 1]! - row[i]!) * part;
  return Math.max(1, line(at35) + ((line(at55) - line(at35)) * (water - 35)) / 20);
}

export interface Tank {
  litres: number;
  /** Temperature the heat pump is set to. WattF never plans above it, nor changes the legionella cycle. */
  target: number;
  /** Part of a full tank that always has to stay hot, 0 to 1. */
  reserve: number;
  /** Power of the heat pump while it heats water, in kW. */
  power: number;
  /** Hours in which the lost part of the heat falls to 37%. */
  tau: number;
}

const MAINS = 10, ROOM = 18, WATER = 0.001163;
/** Heat in a full tank in kWh, counted from cold mains water. */
export const fullTank = (tank: Tank, target = tank.target) => tank.litres * WATER * (target - MAINS);

/** Hot water as a store in kWh of heat. `draw` is what the household uses per hour, in kWh of heat. */
export function tankStore(tank: Tank, level: number, draw: number[], outside: number[], endValue: number): Store {
  const full = fullTank(tank), rest = tank.litres * WATER * (ROOM - MAINS);
  return {
    level, endValue, floor: () => tank.reserve * full, ceiling: () => full,
    powers: [tank.power / 4, tank.power / 2, tank.power],
    next: (now, power, i) => now + power * heatPumpCop(outside[i]!, tank.target) - draw[i]! - Math.max(0, now - rest) / tank.tau
  };
}

export interface House {
  /** Heat lost per degree of difference with outside, in kW. */
  loss: number;
  /** Heat the house holds per degree, in kWh. */
  mass: number;
  /** Heat from people and appliances, in kW. */
  gains: number;
  /** Window area that lets the sun in, in m². */
  windows: number;
  /** Temperature of the water that goes to the floor or radiators. */
  water: number;
  /** Highest power of the heat pump, in kW. */
  power: number;
}

/** Above half its power a heat pump gives less heat for every extra kWh. */
export const heatOf = (house: House, power: number, outside: number) =>
  (power - 0.25 * Math.max(0, power - house.power / 2)) * heatPumpCop(outside, house.water);

export const driftOf = (house: House, inside: number, outside: number, radiation: number) =>
  (house.gains + (house.windows * radiation) / 1000 - house.loss * (inside - outside)) / house.mass;

/** Power that brings the house to `target` within the hour and keeps it there. */
export function steadyPower(house: House, inside: number, target: number, outside: number, radiation: number): number {
  const heat = (target - inside - driftOf(house, inside, outside, radiation)) * house.mass, want = heat / heatPumpCop(outside, house.water), half = house.power / 2;
  return Math.max(0, Math.min(house.power, want <= half ? want : half + (want - half) / 0.75));
}

/** The house as a store, in degrees. `free` is the part of each hour the heat pump is not busy with hot water. */
export function houseStore(house: House, level: number, band: { floor: (i: number) => number; ceiling: (i: number) => number }, sky: { outside: number[]; radiation: number[] }, free: number[], endValue: number): Store {
  return {
    ...band, level, endValue, powers: [0.2, 0.4, 0.6, 0.8, 1].map((p) => p * house.power), limit: (i) => house.power * free[i]!,
    next: (now, power, i) => now + driftOf(house, now, sky.outside[i]!, sky.radiation[i]!) + heatOf(house, power, sky.outside[i]!) / house.mass
  };
}
