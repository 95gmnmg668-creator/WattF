import { heatPumpCop, houseStore, steadyPower, tankStore, type House, type Tank } from './heat.ts';
import { schedule, type Job, type Placed } from './schedule.ts';
import { extraCost, planStore, runStore, steered, type Hour, type Store } from './store.ts';

/** One thing to do. WattF does it when the device can be operated, otherwise it is advice for a person. */
export interface Step {
  device: string;
  /** start: begin a run. heat: make hot water. warm: heat the house ahead. rest: let the house coast. limit: produce no more than the house uses. off: panels off, because using grid power brings in money. */
  action: 'start' | 'heat' | 'warm' | 'rest' | 'limit' | 'off';
  start: number;
  end: number;
  /** Euros saved compared with doing it the usual way. The whole saving of a device is on its first step, and that of a run that follows another one is on the one before it. */
  saving: number;
  by: 'wattf' | 'person';
  /** The person may start it right now, whatever the plan says. If nobody does, WattF starts it at this moment. `saving` is what that costs extra. */
  optional?: true;
}

export interface DayInput {
  /** Whole hours for which the price is known, the first one starts now. `use` is without the devices below. */
  hours: Hour[];
  outside: number[];
  radiation: number[];
  tank?: { spec: Tank; level: number; draw: number[] };
  house?: { spec: House; inside: number; comfort: number; band: number };
  /** Appliances that are ready. `from` is when they would normally start. */
  jobs?: Job[];
  /** Solar inverter that can be limited. */
  inverter?: boolean;
  /** Highest power from the grid in kW. */
  maxPower?: number;
  /** Devices that WattF may operate. */
  operable?: string[];
  /** Less than this is not worth the wait, in euros per appliance run. */
  worth?: number;
}

export interface DayPlan {
  steps: Step[];
  /** Expected power per hour of every device, in kW. */
  load: Record<string, number[]>;
  saving: number;
}

const HOUR = 3_600_000;
// Whatever the settings say, the plan never lets the house or the water get colder than this
// Below this many euros a day it is not worth disturbing the heating
const LEAST_HEATING = 0.1;
const COLDEST_HOUSE = 15, LEAST_WATER = 0.2;

/** Plans the devices one after the other, each one seeing the power of those before it. One heat pump makes either hot water or heat. */
export function planDay(input: DayInput): DayPlan {
  const { outside, radiation } = input, n = input.hours.length, steps: Step[] = [], load: Record<string, number[]> = {};
  const hours = input.hours.map((h) => (input.inverter ? steered(h) : { ...h }));
  const by = (device: string): Step['by'] => (input.operable?.includes(device) ? 'wattf' : 'person');
  const usual = quarterOf(hours.map((h) => Math.max(0.01, extraCost(h, 1))));
  const costOf = (powers: number[]) => powers.reduce((sum, p, i) => sum + extraCost(hours[i]!, p), 0);
  const add = (device: string, powers: number[]) => { load[device] = powers; powers.forEach((p, i) => { hours[i]!.use += p; }); };
  const block = (device: string, action: Step['action'], on: (i: number) => boolean, saving: number) => {
    for (let i = 0, first = true; i < n; i++) {
      if (!on(i)) continue;
      const from = i;
      while (i + 1 < n && on(i + 1)) i++;
      steps.push({ device, action, start: hours[from]!.start, end: hours[i]!.start + HOUR, saving: first ? saving : 0, by: by(device) });
      first = false;
    }
  };
  if (!n) return { steps, load, saving: 0 };

  let free = hours.map(() => 1);
  if (input.tank) {
    const spec = { ...input.tank.spec, reserve: Math.max(LEAST_WATER, input.tank.spec.reserve) }, worth = usual / heatPumpCop(outside[0]!, spec.target);
    const store = tankStore(spec, input.tank.level, input.tank.draw, outside, worth), plan = planStore(store, hours);
    const plain = runStore(store, thermostat(store, spec), n);
    const saving = costOf(plain.powers) - plan.cost + (plan.levels.at(-1)! - plain.levels.at(-1)!) * worth;
    free = plan.powers.map((p) => 1 - p / spec.power);
    block('boiler', 'heat', (i) => plan.powers[i]! > 0, saving);
    add('boiler', plan.powers);
  }
  if (input.house) {
    const { spec, inside, band } = input.house, comfort = Math.max(COLDEST_HOUSE, input.house.comfort), floor = Math.max(COLDEST_HOUSE, comfort - band);
    const worth = (usual / heatPumpCop(outside[0]!, spec.water)) * spec.mass;
    const store = houseStore(spec, inside, { floor: () => floor, ceiling: () => comfort + band }, { outside, radiation }, free, worth);
    const plan = planStore(store, hours), steady = runStore(store, (level, i) => Math.min(spec.power * free[i]!, steadyPower(spec, level, comfort, outside[i]!, radiation[i]!)), n);
    const saving = costOf(steady.powers) - plan.cost + (plan.levels.at(-1)! - steady.levels.at(-1)!) * worth;
    if (saving >= LEAST_HEATING) {
      const more = (i: number) => plan.powers[i]! > steady.powers[i]! + 0.1 * spec.power, less = (i: number) => plan.powers[i]! < steady.powers[i]! - 0.1 * spec.power;
      block('heating', 'warm', more, saving);
      block('heating', 'rest', less, steps.some((s) => s.device === 'heating') ? 0 : saving);
      add('heating', plan.powers);
    } else add('heating', steady.powers);
  }

  const jobs = input.jobs ?? [], worth = input.worth ?? 0;
  // the usual moment, as if the appliance were alone in the house
  const normal = new Map(jobs.map((j) => [j.id, schedule([{ ...j, after: undefined, notWith: undefined, allowed: undefined, to: j.from + j.hours }], hours)[0]?.cost]));
  // a run and the one that follows it are one decision
  const gain = (list: Placed[], id: string) => list.filter((p) => p.id === id || jobs.find((j) => j.id === p.id)!.after === id).reduce((sum, p) => sum + (normal.get(p.id) ?? p.cost) - p.cost, 0);
  let placed = schedule(jobs, hours, input.maxPower);
  // what gains too little starts at the usual moment, provided the other rules allow that
  const small = new Set(placed.map((p) => p.id).filter((id) => { const lead = jobs.find((j) => j.id === id)!.after; return gain(placed, lead && placed.some((p) => p.id === lead) ? lead : id) < worth; }));
  if (small.size) {
    const again = schedule(jobs.map((j) => (small.has(j.id) ? { ...j, to: j.from + j.hours } : j)), hours, input.maxPower);
    if (again.length === placed.length) placed = again;
  }
  for (const p of placed) {
    const job = jobs.find((j) => j.id === p.id)!;
    steps.push({ device: job.id, action: 'start', start: hours[p.start]!.start, end: hours[p.start]!.start + job.hours * HOUR, saving: job.after && placed.some((q) => q.id === job.after) ? 0 : Math.max(0, gain(placed, job.id)), by: p.forced ? 'person' : by(job.id), ...(job.always && { optional: true as const }) });
    load[job.id] = hours.map((_, i) => (i >= p.start && i < p.start + job.hours ? job.kwh / job.hours : 0));
  }
  for (const job of jobs) load[job.id]?.forEach((p, i) => { hours[i]!.use += p; });

  if (input.inverter) {
    const real = input.hours, left = (i: number) => hours[i]!.sun > hours[i]!.use;
    const won = (i: number) => costOfHour(real[i]!, hours[i]!.use) - costOfHour(hours[i]!, hours[i]!.use);
    for (const [action, on] of [['off', (i: number) => real[i]!.buy < 0 && real[i]!.sun > 0], ['limit', (i: number) => real[i]!.buy >= 0 && real[i]!.sell < 0 && left(i)]] as const) {
      const saving = real.reduce((sum, _, i) => sum + (on(i) ? won(i) : 0), 0);
      if (saving >= 0.01) block('solar', action, on, saving);
    }
  }
  steps.sort((a, b) => a.start - b.start);
  return { steps, load, saving: steps.reduce((sum, s) => sum + s.saving, 0) };
}

const costOfHour = (h: Hour, use: number) => { const net = use - h.sun; return net * (net > 0 ? h.buy : h.sell); };

const quarterOf = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length * 0.3)] ?? 0;

/** What a boiler does by itself: heat up fully as soon as a good part of the hot water is gone. */
function thermostat(store: Store, tank: Tank): (level: number, i: number) => number {
  let on = false;
  return (level, i) => {
    const full = store.ceiling(i);
    if (level < 0.7 * full) on = true;
    if (level >= 0.97 * full) on = false;
    return on ? tank.power : 0;
  };
}
