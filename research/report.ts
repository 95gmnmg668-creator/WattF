// Works out what every automation saves in a made-up house, on real prices and real weather. Run: npm run research, or only some parts: npm run research voorzichtig
import { readFileSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { bestHours } from './hours.ts';
import { period, RULES_2026, RULES_2027 } from './data.ts';
import { hotCycle, priceHours, priceOfOne, thresholds, waiting } from './runs.ts';
import { DEFAULTS, simulate, type Options, type Result } from './simulate.ts';

type Change = Partial<Options>;
const year = period();
export const MEASURES: Record<string, Change> = {
  boiler: { boiler: 'plan' }, heating: { heating: 'plan' }, dishwasher: { dishwasher: 'evening' }, laundry: { laundry: 'timer' }, inverter: { inverter: 'limit' }
};
const all = Object.assign({}, ...Object.values(MEASURES)) as Change;
const cache = new Map<string, Result>();
const run = (change: Change = {}, rows = year, key = '') => {
  const id = key + JSON.stringify(change);
  if (!cache.has(id)) cache.set(id, simulate(rows, change));
  return cache.get(id)!;
};
/** Yearly saving. Heating is compared with a thermostat that gives the same average temperature, so that being colder does not count as clever. */
function steadyAt(mean: number, change: Change, rows = year, key = '') {
  let comfort = DEFAULTS.comfort;
  for (let k = 0; k < 4; k++) comfort += mean - run({ ...change, comfort }, rows, key).heating.mean;
  return run({ ...change, comfort }, rows, key);
}
function saving(change: Change, base: Change = {}, rows = year, key = '') {
  const after = run({ ...base, ...change }, rows, key), heats = (change.heating ?? base.heating ?? 'steady') !== 'steady';
  const before = heats && (base.heating ?? 'steady') === 'steady' ? steadyAt(after.heating.mean, base, rows, key) : run(base, rows, key);
  return before.cost - after.cost;
}
const names = Object.keys(MEASURES), round = (v: number) => Math.round(v * 10) / 10;
type Out = Record<string, unknown>;

/** Eco of a comparable dishwasher, see docs/bedienen.md. */
const ECO = { kwh: 0.54, hours: 5 };
/** What can be controlled with the least assumptions: hot water never below 60%, eco, a poor solar forecast, and no control of the panels. */
const CAREFUL: Change = { tank: { ...DEFAULTS.tank, reserve: 0.6 }, dish: ECO, error: 0.6 };
const STEERED: Change = { boiler: 'plan', heating: 'plan', dishwasher: 'evening', laundry: 'timer' };
const YEARS: [string, number?][] = [['laatste jaar'], ['2025', 2025], ['2024', 2024]];

const settings: Record<string, [Change, number?]> = {
  'voorbeeldhuis': [{}], 'geen zonnepanelen': [{ kwp: 0 }], '3 kWp': [{ kwp: 3 }], '7 kWp': [{ kwp: 7 }], 'boiler 300 liter': [{ tank: { ...DEFAULTS.tank, litres: 300 } }],
  'boiler op 60 graden': [{ tank: { ...DEFAULTS.tank, target: 60 } }], 'veel warm water': [{ hotWater: 10 }], 'altijd 60% warm water over': [{ tank: { ...DEFAULTS.tank, reserve: 0.6 } }],
  'licht huis': [{ house: { ...DEFAULTS.house, mass: 5 } }], 'zwaar huis met vloerverwarming': [{ house: { ...DEFAULTS.house, mass: 20 } }],
  'matig geïsoleerd, radiatoren': [{ house: { ...DEFAULTS.house, loss: 0.26, water: 45, power: 4 } }],
  'verwarming mag 1 graad schuiven': [{ band: 1 }], 'verwarming mag 0,25 graad schuiven': [{ band: 0.25 }],
  'salderen, regels van 2026': [{ rules: RULES_2026 }], 'teruglevering zonder btw': [{ rules: { ...RULES_2027, sellVat: false } }],
  'vast contract 0,25 en 0,06': [{ rules: { ...RULES_2027, fixed: { buy: 0.25, sell: 0.06 } } }], 'nettarief per uur zoals 2029': [{ gridPrice: grid2029 }],
  'perfecte zonvoorspelling': [{ error: 0 }], 'slechte zonvoorspelling': [{ error: 0.6 }], 
  'boiler 150 liter': [{ tank: { ...DEFAULTS.tank, litres: 150 } }], 'vaker thuis': [{ home: true }], 'vaatwasser op eco': [{ dish: ECO }],
   'jaar 2024': [{}, 2024], 'jaar 2025': [{}, 2025]
};
/** Rough: only the most expensive and the free hours are known from the draft decision, the rest is set to half. */
function grid2029(month: number, hour: number) {
  const winter = month >= 10 || month <= 3;
  return 0.17 * (winter && hour >= 18 && hour < 22 ? 1 : !winter && hour >= 11 && hour < 17 ? 0 : 0.5);
}
const setting = (name: string): Out => {
  const [change, y] = settings[name]!, rows = y ? period(y) : year, key = y ? String(y) : '';
  return { [name]: { kosten: round(run(change, rows, key).cost), ...Object.fromEntries(names.map((k) => [k, round(saving(MEASURES[k]!, change, rows, key))])), samen: round(saving(all, change, rows, key)) } };
};
const measured = (rows: Record<string, number>) => Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, round(v)]));

const parts: Record<string, () => Out> = {
  basis: () => { const b = run(); return { basis: measured({ totaal: b.cost, boiler: b.boiler.cost, 'boiler kWh': b.boiler.kwh, verwarming: b.heating.cost, 'verwarming kWh': b.heating.kwh, vaatwasser: b.dishwasher, wasmachine: b.washer, droger: b.dryer, 'zon kWh': b.sun, 'terug kWh': b.sold }) }; },
  boiler: () => ({ boiler: Object.fromEntries((['thermostat', 'night', 'noon', 'cheapest', 'sun', 'twice', 'plan'] as const).map((boiler) => { const r = run({ boiler }); return [boiler, measured({ besparing: saving({ boiler }), kWh: r.boiler.kwh, 'gemiddeld gevuld %': (r.boiler.mean / 9.304) * 100, 'laagste vulling %': (r.boiler.lowest / 9.304) * 100 })]; })) }),
  los: () => ({ los: measured({
    'nachtverlaging 2 graden': saving({ heating: 'setback' }), 'halve graad op en af in 6 goedkoopste en duurste uren': saving({ heating: 'rule' }), 'vaatwasser timer 03:00': saving({ dishwasher: 'timer' }), 'vaatwasser klaar om 07:00': saving({ dishwasher: 'morning' }),
    'vaatwasser klaar om 17:00': saving({ dishwasher: 'evening' }), 'was alleen als je thuis bent': saving({ laundry: 'plan' }), 'was op eigen timer': saving({ laundry: 'timer' }), 'omvormer begrenzen': saving({ inverter: 'limit' }),
    'omvormer pauze bij negatieve teruglevering': saving({ inverter: 'pause' }), 'omvormer pauze bij negatieve afname': saving({ inverter: 'rare' }), '10 watt minder sluipverbruik': saving({ standby: 0.01 }), 'een graad lager stoken': run().cost - run({ comfort: 19 }).cost
  }) }),
  airco: () => { const t = run({ cooling: 'thermostat' }), c = run({ cooling: 'plan' }), l = run({ cooling: 'thermostat', inverter: 'limit' }); return { airco: measured({ 'kosten thermostaat': t.cost - run().cost, 'kosten vooruit koelen': c.cost - run().cost, 'kWh thermostaat': t.cooling.kwh, 'kWh vooruit koelen': c.cooling.kwh, 'kosten thermostaat met begrensde omvormer': l.cost - run({ inverter: 'limit' }).cost }) }; },
  paren: () => { const o: Record<string, number> = {}; for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) { const x = MEASURES[names[a]!]!, y = MEASURES[names[b]!]!; o[`${names[a]} + ${names[b]}`] = saving({ ...x, ...y }) - saving(x) - saving(y); } return { paren: measured(o) }; },
  samen: () => ({ samen: measured({ som: names.reduce((n, k) => n + saving(MEASURES[k]!), 0), samen: saving(all), 'zonder elkaar te zien': saving({ ...all, blind: true }), 'met simpele regels': saving({ ...all, boiler: 'twice', heating: 'rule' }), 'hoogste vermogen kW': run({ ...all, blind: true }).peak }) }),
  verdeling: () => {
    const smart = run(all), plain = steadyAt(smart.heating.mean, {}), gains = Object.keys(plain.days).map((d) => ({ d, gain: plain.days[d]! - smart.days[d]! })).sort((a, b) => b.gain - a.gain), sum = (l: typeof gains) => l.reduce((n, x) => n + x.gain, 0);
    return { verdeling: measured({ totaal: sum(gains), 'beste 10 dagen': sum(gains.slice(0, 10)), 'beste 30 dagen': sum(gains.slice(0, 30)), 'dagen boven 1 euro': gains.filter((g) => g.gain > 1).length, 'dagen onder 10 cent': gains.filter((g) => g.gain < 0.1).length }), 'beste dagen': gains.slice(0, 8).map((g) => `${g.d}: ${g.gain.toFixed(2)}`), maanden: measured(Object.fromEntries(Object.keys(plain.months).map((m) => [m, plain.months[m]! - smart.months[m]!]))) };
  },
  weg: () => ({ weg: measured(Object.fromEntries([['een week in januari', '2026-01-10', '2026-01-16'], ['een weekend in januari', '2026-01-10', '2026-01-11'], ['een week in mei', '2026-05-09', '2026-05-15']].map(([n, from, to]) => [n, run({ away: { from: from!, to: to!, lower: false } }).cost - run({ away: { from: from!, to: to!, lower: true } }).cost]))) }),
  standen: () => {
    const levels: [string, Change][] = [['boiler', { boiler: 'plan' }], ['+ vaatwasser voor 07:00, was als je thuis bent', { dishwasher: 'morning', laundry: 'plan' }], ['+ halve graad speling', { heating: 'plan' }], ['+ vaatwasser tot 17:00, was op timer', { dishwasher: 'evening', laundry: 'timer' }], ['+ omvormer begrenzen', { inverter: 'limit' }]];
    let change: Change = {};
    return { standen: Object.fromEntries(levels.map(([name, extra]) => { change = { ...change, ...extra }; return [name, measured({ 'bij gelijke temperatuur': saving(change), 'inclusief kouder huis': run().cost - run(change).cost })]; })) };
  },
  voorzichtig: () => ({ voorzichtig: Object.fromEntries(YEARS.map(([name, y]) => {
    const rows = y ? period(y) : year, key = y ? String(y) : '', of = (change: Change, base: Change) => saving(change, base, rows, key);
    return [name, measured({ kosten: run(CAREFUL, rows, key).cost, samen: of(STEERED, CAREFUL), 'vaatwasser meteen aan': of({ ...STEERED, dishwasher: 'now' }, CAREFUL), 'boiler niet verstelbaar': of({ ...STEERED, boiler: 'thermostat' }, CAREFUL), 'boiler op vaste tijd 13:00': of({ ...STEERED, boiler: 'noon' }, CAREFUL), 'alleen boiler en vaatwasser': of({ boiler: 'plan', dishwasher: 'evening' }, CAREFUL), salderen: of(STEERED, { ...CAREFUL, rules: RULES_2026 }), 'zonder panelen': of(STEERED, { ...CAREFUL, kwp: 0 }) })];
  })) }),
  legionella: () => ({ legionella: { warmtepomp: measured(hotCycle(year, false)), 'met elektrisch element': measured(hotCycle(year, true)) } }),
  'een kWh': () => ({ 'een kWh': Object.fromEntries(Object.entries(priceOfOne(year)).map(([k, v]) => [k, Math.round(v * 100) / 100])) }),
  tijden: () => {
    const limits = [0, 0.05, 0.1, 0.2, 0.3, 0.5];
    return { 'goedkoopste moment boiler': bestHours(year), prijzen: Object.fromEntries([undefined, 2025, 2024].map((y) => [y ?? 'afgelopen jaar', priceHours(period(y))])), wachten: {
      'vaatwasser 20:00, klaar om 07:00': thresholds(waiting(year, { kwh: 1, hours: 2, ready: 20, latest: 11 }), limits), 'vaatwasser 20:00, klaar om 17:00': thresholds(waiting(year, { kwh: 1, hours: 2, ready: 20, latest: 21 }), limits),
      'vaatwasser 09:00, klaar om 17:00': thresholds(waiting(year, { kwh: 1, hours: 2, ready: 9, latest: 8 }), limits), 'vaatwasser 13:00, klaar om 19:00': thresholds(waiting(year, { kwh: 1, hours: 2, ready: 13, latest: 6 }), limits),
      'was 09:00, klaar om 18:00': thresholds(waiting(year, { kwh: 0.8, hours: 2, ready: 9, latest: 9 }), limits), 'droger 18:00, klaar om 22:00': thresholds(waiting(year, { kwh: 1.6, hours: 2, ready: 18, latest: 4 }), limits)
    } };
  }
};

if (isMainThread) {
  const only = process.argv.slice(2), file = new URL('results.json', import.meta.url);
  const queue = [...Object.keys(parts).map((p) => ['part', p]), ...Object.keys(settings).map((p) => ['setting', p])].filter((q) => !only.length || only.includes(q[1]!)), found = new Map<string, Out>();
  const order = queue.map((q) => q.join());
  const work = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const mine = job;
      await new Promise<void>((done, fail) => {
        const w = new Worker(new URL(import.meta.url), { workerData: mine });
        w.once('message', (m: Out) => found.set(mine.join(), m)); w.once('error', fail); w.once('exit', () => done());
      });
    }
  };
  await Promise.all(Array.from({ length: 4 }, work));
  const out = (only.length ? JSON.parse(readFileSync(file, 'utf8')) : {}) as Out, homes = (out.huizen ?? {}) as Out;
  for (const id of order) Object.assign(id.startsWith('part') ? out : homes, found.get(id));
  delete out.huizen;
  out.huizen = homes;
  writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
  console.log(JSON.stringify(out, null, 1));
} else {
  const [kind, name] = workerData as [string, string];
  parentPort!.postMessage(kind === 'part' ? parts[name]!() : setting(name));
}
