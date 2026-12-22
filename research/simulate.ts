import { driftOf, fullTank, heatOf, heatPumpCop, houseStore, steadyPower, tankStore, type House, type Tank } from '../shared/heat.ts';
import { schedule, type Job } from '../shared/schedule.ts';
import { extraCost, planStore, steered, type Hour } from '../shared/store.ts';
import { pricesOf, RULES_2027, type Row, type Rules } from './data.ts';

/** A made-up household. Nothing here was measured in a real home. */
export const BASE = [0.2, 0.2, 0.2, 0.2, 0.2, 0.25, 0.35, 0.45, 0.35, 0.3, 0.3, 0.3, 0.35, 0.3, 0.3, 0.3, 0.4, 0.7, 0.7, 0.5, 0.45, 0.45, 0.35, 0.25];
export const DRAW = [0, 0, 0, 0, 0, 0, 0.1, 0.27, 0.13, 0.03, 0.02, 0.02, 0.04, 0.02, 0.01, 0.01, 0.02, 0.05, 0.08, 0.05, 0.03, 0.08, 0.04, 0];

export interface Options {
  rules: Rules;
  kwp: number;
  tank: Tank;
  /** kWh of heat in the hot water used per day. */
  hotWater: number;
  house: House;
  /** thermostat: whenever it cools down. sun: when there is enough surplus right now, otherwise at 3:00.  night, noon: a timer. cheapest: the cheapest price of the day. twice: the cheapest moment of the night and of the day, own sun and outside air included. plan: looks ahead over all known prices. */
  boiler: 'thermostat' | 'night' | 'noon' | 'cheapest' | 'twice' | 'sun' | 'plan';
  /** rule: half a degree warmer in the six cheapest hours, half a degree cooler in the six most expensive ones. */
  heating: 'steady' | 'setback' | 'rule' | 'plan';
  comfort: number;
  band: number;
  dishwasher: 'now' | 'timer' | 'morning' | 'evening' | 'off';
  dish: { kwh: number; hours: number };
  /** Someone is home every day, which also uses more power in the daytime. */
  home: boolean;
  /** plan: only while someone is home. timer: the washing machine may also run while everyone is out. */
  laundry: 'now' | 'plan' | 'timer' | 'off';
  /** limit: never more than the house uses when feeding back costs money. pause: off when feeding back costs money. rare: off only when buying brings in money. */
  inverter: 'full' | 'limit' | 'pause' | 'rare';
  cooling: 'none' | 'thermostat' | 'plan';
  maxPower: number;
  /** Devices plan without seeing each other. */
  blind: boolean;
  /** Spread of the error in the solar forecast. */
  error: number;
  /** Constant power that is switched off, in kW. */
  standby: number;
  /** Extra price per kWh for the grid, by month (1-12) and hour. */
  gridPrice?: (month: number, hour: number) => number;
  /** Days without anyone home, first and last. `lower` lets the house and the hot water cool down until noon of the last day. */
  away?: { from: string; to: string; lower: boolean };
}

export const DEFAULTS: Options = {
  rules: RULES_2027, kwp: 5, hotWater: 6.5,
  tank: { litres: 200, target: 50, reserve: 0.4, power: 1.8, tau: 110 },
  house: { loss: 0.16, mass: 10, gains: 0.35, windows: 3, water: 35, power: 2.4 },
  boiler: 'thermostat', heating: 'steady', comfort: 20, band: 0.5, dishwasher: 'now', laundry: 'now', inverter: 'full', cooling: 'none',
  dish: { kwh: 1, hours: 2 }, home: false, maxPower: 17, blind: false, error: 0.3, standby: 0
};

export interface Result {
  cost: number; bought: number; sold: number; sun: number;
  boiler: { kwh: number; cost: number; starts: number; lowest: number; mean: number };
  heating: { kwh: number; cost: number; mean: number; lowest: number; highest: number; hours: number };
  cooling: { kwh: number; cost: number; hot: number };
  dishwasher: number; washer: number; dryer: number;
  peak: number; months: Record<string, number>; days: Record<string, number>;
}

function random(seed: number) {
  let s = seed;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const COOL_POWER = 0.8, COOL_COP = 4.5;

export function simulate(period: Row[], change: Partial<Options> = {}): Result {
  const o = { ...DEFAULTS, ...change }, n = period.length, rnd = random(7);
  const base = BASE.map((p, h) => (o.home && h >= 9 && h < 17 ? p + 0.15 : p));
  const price = period.map((r) => { const p = pricesOf(r, o.rules); return o.gridPrice ? { ...p, buy: p.buy + o.gridPrice(Number(r.date.slice(5, 7)), r.hour) } : p; }), sun = period.map((r) => (o.kwp * 0.85 * r.radiation) / 1000);
  // one error per day: a cloudy day is cloudy for all plans
  const wrong = new Map<string, number>();
  for (const r of period) if (!wrong.has(r.date)) wrong.set(r.date, Math.exp(o.error * Math.sqrt(-2 * Math.log(rnd() || 0.5)) * Math.cos(6.283 * rnd())));
  const full = fullTank(o.tank), result: Result = {
    cost: 0, bought: 0, sold: 0, sun: 0, boiler: { kwh: 0, cost: 0, starts: 0, lowest: full, mean: 0 }, heating: { kwh: 0, cost: 0, mean: 0, lowest: 99, highest: 0, hours: 0 },
    cooling: { kwh: 0, cost: 0, hot: 0 }, dishwasher: 0, washer: 0, dryer: 0, peak: 0, months: {}, days: {}
  };
  let water = full * 0.8, inside = o.comfort, heatingWater = false, wasOn = false, moments: number[] = [];
  let pending: { job: Job; day: number }[] = [];
  const running: { id: string; left: number; power: number }[] = [];
  const planned = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    const row = period[i]!, now = price[i]!;
    // prices are known until the end of today, and from 14:00 until the end of tomorrow
    let end = i;
    const today = row.date;
    let second = '';
    while (end < n && end - i < 34) {
      const d = period[end]!.date;
      if (d !== today) { if (!second) second = d; if (row.hour < 14 || d !== second) break; }
      end++;
    }
    const size = end - i, at = Array.from({ length: size }, (_, k) => i + k);
    const seen: Hour[] = at.map((j) => ({
      start: period[j]!.start, buy: price[j]!.buy, sell: price[j]!.sell,
      use: base[period[j]!.hour]!, sun: j === i ? sun[j]! : sun[j]! * wrong.get(period[j]!.date)!
    })).map((h) => (o.inverter === 'limit' ? steered(h) : h));
    const real: Hour = { start: row.start, buy: now.buy, sell: now.sell, use: base[row.hour]! - o.standby, sun: sun[i]! };
    const add = (powers: number[]) => { if (!o.blind) powers.forEach((p, k) => { if (seen[k]) seen[k]!.use += p; }); };
    for (const r of running) add(Array.from({ length: r.left }, () => r.power));
    const outside = at.map((j) => period[j]!.outside), radiation = at.map((j) => period[j]!.radiation);
    const cheap = [...seen].map((h) => Math.max(0.01, extraCost(h, 1))).sort((a, b) => a - b);
    const usual = cheap[Math.floor(cheap.length * 0.3)]!;

    const gone = (j: number) => !!o.away && period[j]!.date >= o.away.from && period[j]!.date <= o.away.to;
    const low = !!o.away?.lower && gone(i) && !(row.date === o.away.to && row.hour >= 12);
    // hot water
    const draw = at.map((j) => (gone(j) ? 0 : o.hotWater * DRAW[period[j]!.hour]!));
    const store = tankStore(o.tank, water, draw, outside, usual / heatPumpCop(row.outside, o.tank.target));
    let boiler = 0, boilerPlan: number[] = [];
    const tooCold = water < store.floor(0) + draw[0]!;
    if (o.boiler === 'plan') { boilerPlan = planStore(store, seen).powers; boiler = boilerPlan[0]!; }
    else {
      if (o.boiler === 'night' || (o.boiler === 'sun' && water < 0.7 * full)) moments = [3]; else if (o.boiler === 'sun') moments = [];
      if (o.boiler === 'noon') moments = [13];
      if ((o.boiler === 'cheapest' || o.boiler === 'twice') && (row.hour === 0 || !moments.length)) {
        const cheapestIn = (from: number, to: number) => {
          let least = Infinity, pick = -1;
          for (let k = 0; k + 1 < size && period[i + k + 1]!.date === today; k++) {
            const h = period[i + k]!.hour;
            if (h < from || h >= to) continue;
            const c = o.boiler === 'cheapest' ? seen[k]!.buy + seen[k + 1]!.buy : [k, k + 1].reduce((sum, q) => sum + extraCost(seen[q]!, o.tank.power) / heatPumpCop(outside[q]!, o.tank.target), 0);
            if (c < least) { least = c; pick = h; }
          }
          return pick;
        };
        moments = o.boiler === 'cheapest' ? [cheapestIn(0, 24)] : [cheapestIn(0, 7), cheapestIn(9, 18)];
      }
      if (o.boiler === 'thermostat' ? water < 0.7 * full : moments.includes(row.hour) || (o.boiler === 'sun' && real.sun - real.use > 0.8 * o.tank.power) || tooCold) heatingWater = true;
      if (heatingWater) boiler = Math.min(o.tank.power, Math.max(0, (full - water + draw[0]!) / heatPumpCop(row.outside, o.tank.target)));
      if (water + boiler * heatPumpCop(row.outside, o.tank.target) - draw[0]! >= full * 0.97) heatingWater = false;
    }
    // the last bit does not need the full hour
    if (low) boiler = 0;
    boiler = Math.min(boiler, Math.max(0, (full - water + draw[0]!) / heatPumpCop(row.outside, o.tank.target)));
    if (boiler > 0 && !wasOn) result.boiler.starts++;
    wasOn = boiler > 0;
    water = store.next(water, boiler, 0);
    result.boiler.lowest = Math.min(result.boiler.lowest, water); result.boiler.mean += water / n;
    add(o.boiler === 'plan' ? boilerPlan : [boiler]);

    // heating
    const free = at.map((_, k) => 1 - Math.min(1, (o.boiler === 'plan' ? boilerPlan[k]! : k ? 0 : boiler) / o.tank.power));
    const order = seen.slice(0, 24).map((h) => h.buy).sort((a, b) => a - b), bottom = order[5] ?? -1, top = order[order.length - 6] ?? 9;
    const floorAt = (h: number) => low ? 15 : (o.heating === 'setback' ? (h >= 23 || h < 6 ? o.comfort - 2 : o.comfort)
      : o.heating === 'rule' ? o.comfort + (top - bottom < 0.05 ? 0 : now.buy <= bottom ? o.band : now.buy >= top ? -o.band : 0) : o.comfort);
    let heat = 0;
    const season = row.outside < 16;
    if (season && o.heating === 'plan') {
      const night = (k: number) => { const h = period[i + k]!.hour; return h >= 23 || h < 6; };
      const band = { floor: (k: number) => o.comfort - o.band - (night(k) ? 0.5 : 0), ceiling: () => o.comfort + o.band };
      const rest = houseStore(o.house, inside, band, { outside, radiation }, free, (usual / heatPumpCop(row.outside, o.house.water)) * o.house.mass);
      const plan = planStore(rest, seen);
      heat = Math.min(plan.powers[0]!, o.house.power * free[0]!);
      add([heat, ...plan.powers.slice(1)]);
    } else if (season) {
      heat = Math.min(o.house.power * free[0]!, steadyPower(o.house, inside, floorAt(row.hour), row.outside, row.radiation));
      add([heat]);
    }
    inside += driftOf(o.house, inside, row.outside, row.radiation) + heatOf(o.house, heat, row.outside) / o.house.mass;

    // cooling with an air conditioner; windows and blinds take away part of the sun
    let cool = 0;
    if (o.cooling !== 'none' && !season) {
      const next = (t: number, power: number, k: number) => t + driftOf({ ...o.house, windows: o.house.windows * 0.6 }, t, outside[k]!, radiation[k]!) - (power * COOL_COP) / o.house.mass;
      if (o.cooling === 'thermostat') cool = Math.max(0, Math.min(COOL_POWER, ((next(inside, 0, 0) - 24) * o.house.mass) / COOL_COP));
      else if (inside > 22 && Math.max(...outside.slice(0, 12)) > 23) {
        const store = { level: inside, floor: () => 15, ceiling: () => 24, powers: [0.2, 0.4, 0.6, 0.8], next: (t: number, p: number, k: number) => next(t, t < 22 ? 0 : p, k), endValue: 0 };
        const plan = planStore(store, seen);
        cool = plan.powers[0]!; add(plan.powers);
      }
      inside += (-cool * COOL_COP) / o.house.mass - (driftOf(o.house, inside, row.outside, row.radiation) - driftOf({ ...o.house, windows: o.house.windows * 0.6 }, inside, row.outside, row.radiation));
      if (inside > 24.3) result.cooling.hot++;
    } else if (inside > 26) inside = 26; // windows open
    if (o.cooling === 'none' && inside > 25) inside = Math.max(25, Math.min(inside, row.outside + 2)); // windows open

    // appliances
    if (o.dishwasher !== 'off' && row.hour === 20 && row.weekday !== 0 && row.weekday !== 3) {
      const start = o.dishwasher === 'timer' ? 27 : 20, last = o.dishwasher === 'morning' ? 31 : o.dishwasher === 'evening' ? 41 : start + o.dish.hours;
      pending.push({ day: i - 20, job: { id: 'dishwasher', ...o.dish, from: start, to: last } });
    }
    if (o.laundry !== 'off' && row.hour === 9 && [0, 2, 4, 6].includes(row.weekday)) {
      const work = row.weekday === 2 || row.weekday === 4, home = work && !o.home ? 18 : 9, first = o.laundry === 'timer' ? 9 : home;
      const fixed = o.laundry === 'now';
      // loaded in the morning on work days when WattF may choose, dryer only while someone is home and awake
      pending.push({ day: i - 9, job: { id: 'washer', kwh: 0.8, hours: 2, from: first, to: fixed ? first + 2 : 21 } });
      pending.push({ day: i - 9, job: { id: 'dryer', kwh: 1.6, hours: 2, from: Math.max(home, first + 2), to: fixed ? first + 4 : 23, after: 'washer' } });
    }
    if (pending.length) {
      const jobs = pending.map((p) => ({ ...p.job, from: Math.max(0, p.day + p.job.from - i), to: p.day + p.job.to - i, after: pending.some((q) => q.job.id === p.job.after) ? p.job.after : undefined }));
      const placed = o.blind ? jobs.flatMap((j) => schedule([{ ...j, from: j.after ? j.from + 2 : j.from, after: undefined }], seen)) : schedule(jobs.filter((j) => j.to <= size || j.to - j.from <= size), seen, o.maxPower);
      planned.clear();
      for (const p of placed) planned.set(p.id, p.start);
      pending = pending.filter((p) => {
        const j = jobs.find((x) => x.id === p.job.id)!, forced = j.to - j.hours <= 0;
        if (planned.get(p.job.id) !== 0 && !forced) return true;
        running.push({ id: p.job.id, left: j.hours, power: j.kwh / j.hours });
        return false;
      });
    }
    const use: Record<string, number> = {};
    for (const r of running) { use[r.id] = r.power; r.left--; }
    for (let k = running.length - 1; k >= 0; k--) if (running[k]!.left <= 0) running.splice(k, 1);

    // the meter
    const load = real.use + boiler + heat + cool + Object.values(use).reduce((a, b) => a + b, 0);
    let made = real.sun;
    if (o.inverter === 'limit' && now.sell < 0) made = Math.min(made, load);
    if (o.inverter === 'pause' && now.sell < 0) made = 0;
    if ((o.inverter === 'limit' || o.inverter === 'rare') && now.buy < 0) made = 0;
    const net = load - made, cost = net * (net > 0 ? now.buy : now.sell);
    result.cost += cost; result.sun += made;
    if (net > 0) result.bought += net; else result.sold -= net;
    result.peak = Math.max(result.peak, net);
    const month = row.date.slice(0, 7);
    result.months[month] = (result.months[month] ?? 0) + cost;
    result.days[row.date] = (result.days[row.date] ?? 0) + cost;
    // what each device adds, seen on its own on top of the rest of the house
    const share = (p: number) => extraCost({ ...real, use: load - p, sun: made }, p);
    result.boiler.kwh += boiler; result.boiler.cost += share(boiler);
    result.heating.kwh += heat; result.heating.cost += share(heat);
    result.cooling.kwh += cool; result.cooling.cost += share(cool);
    result.dishwasher += share(use.dishwasher ?? 0); result.washer += share(use.washer ?? 0); result.dryer += share(use.dryer ?? 0);
    if (season) { result.heating.mean += inside; result.heating.hours++; result.heating.lowest = Math.min(result.heating.lowest, inside); result.heating.highest = Math.max(result.heating.highest, inside); }
  }
  result.heating.mean /= result.heating.hours;
  return result;
}
