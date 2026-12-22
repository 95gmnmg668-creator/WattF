// Works out what every automation saves in a made-up house, on real prices and real weather. Run: npm run research
import { writeFileSync } from 'node:fs';
import { bestHours } from './hours.ts';
import { period, RULES_2026, RULES_2027 } from './data.ts';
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
const out: Record<string, unknown> = {};
const table = (name: string, rows: Record<string, number>) => {
  out[name] = Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, Math.round(v * 10) / 10]));
  console.log(`\n${name}`);
  for (const [k, v] of Object.entries(rows)) console.log(`  ${k.padEnd(46)} ${v.toFixed(1).padStart(8)}`);
};

const base = run();
table('Basis, euro per jaar', { totaal: base.cost, boiler: base.boiler.cost, 'boiler kWh': base.boiler.kwh, verwarming: base.heating.cost, 'verwarming kWh': base.heating.kwh, vaatwasser: base.dishwasher, wasmachine: base.washer, droger: base.dryer, 'zon kWh': base.sun, 'terug kWh': base.sold });
table('Losse regels, besparing per jaar', {
  'boiler: vaste tijd 03:00': saving({ boiler: 'night' }), 'boiler: vaste tijd 13:00': saving({ boiler: 'noon' }), 'boiler: goedkoopste uur': saving({ boiler: 'cheapest' }),
  'boiler: goedkoopste uur nacht en dag': saving({ boiler: 'twice' }), 'boiler: vooruit plannen': saving({ boiler: 'plan' }),
  'verwarming: nachtverlaging 2 graden': saving({ heating: 'setback' }), 'verwarming: halve graad op en af': saving({ heating: 'rule' }), 'verwarming: vooruit plannen': saving({ heating: 'plan' }),
  'vaatwasser: timer 03:00': saving({ dishwasher: 'timer' }), 'vaatwasser: klaar om 07:00': saving({ dishwasher: 'morning' }), 'vaatwasser: klaar om 17:00': saving({ dishwasher: 'evening' }),
  'was en droger: alleen als je thuis bent': saving({ laundry: 'plan' }), 'was op eigen timer, droger thuis': saving({ laundry: 'timer' }),
  'omvormer: begrenzen op eigen verbruik': saving({ inverter: 'limit' }), 'omvormer: pauze bij negatieve teruglevering': saving({ inverter: 'pause' }), 'omvormer: pauze als afname geld oplevert': saving({ inverter: 'rare' }),
  '10 watt sluipverbruik minder': saving({ standby: 0.01 }),
  'airco zomer: planner tegenover thermostaat': run({ cooling: 'thermostat' }).cost - run({ cooling: 'plan' }).cost, 'airco zomer kost met thermostaat': run({ cooling: 'thermostat' }).cooling.cost,
  'een graad lager stoken': run().cost - run({ comfort: 19 }).cost
});

const names = Object.keys(MEASURES), pairs: Record<string, number> = {};
for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) {
  const x = MEASURES[names[a]!]!, y = MEASURES[names[b]!]!;
  pairs[`${names[a]} + ${names[b]}`] = saving({ ...x, ...y }) - saving(x) - saving(y);
}
table('Paren: extra (+) of dubbel geteld (-)', pairs);
table('Alles samen', {
  'som van de losse regels': names.reduce((n, k) => n + saving(MEASURES[k]!), 0), 'alles samen': saving(all),
  'alles samen, apparaten zien elkaar niet': saving({ ...all, blind: true }), 'met maximaal 5,7 kW (een fase)': saving({ ...all, maxPower: 5.7 }), 'met maximaal 3,5 kW': saving({ ...all, maxPower: 3.5 })
});

const settings: Record<string, [Change, number?]> = {
  basis: [{}], 'geen zonnepanelen': [{ kwp: 0 }], '3 kWp': [{ kwp: 3 }], '7 kWp': [{ kwp: 7 }], 'boiler 300 liter': [{ tank: { ...DEFAULTS.tank, litres: 300 } }],
  'licht huis': [{ house: { ...DEFAULTS.house, mass: 5 } }], 'zwaar huis met vloerverwarming': [{ house: { ...DEFAULTS.house, mass: 20 } }],
  'slecht geisoleerd, radiatoren': [{ house: { ...DEFAULTS.house, loss: 0.26, water: 45, power: 4 } }],
  'salderen nog aan (regels 2026)': [{ rules: RULES_2026 }], 'teruglevering zonder btw': [{ rules: { ...RULES_2027, sellVat: false } }],
  'vast contract 0,25 / 0,06': [{ rules: { ...RULES_2027, fixed: { buy: 0.25, sell: 0.06 } } }],
  'perfecte zonvoorspelling': [{ error: 0 }], 'slechte zonvoorspelling': [{ error: 0.6 }], 'jaar 2024': [{}, 2024], 'jaar 2025': [{}, 2025]
};
const grid: Record<string, Record<string, number>> = {};
for (const [name, [change, y]] of Object.entries(settings)) {
  const rows = y ? period(y) : year, key = y ? String(y) : '';
  grid[name] = { kosten: run(change, rows, key).cost, ...Object.fromEntries(names.map((k) => [k, saving(MEASURES[k]!, change, rows, key)])), samen: saving(all, change, rows, key) };
}
console.log('\nAndere huizen, contracten en jaren\n  ' + ''.padEnd(34) + ['kosten', ...names, 'samen'].map((k) => k.slice(0, 9).padStart(10)).join(''));
for (const [name, row] of Object.entries(grid)) console.log('  ' + name.padEnd(34) + Object.values(row).map((v) => v.toFixed(0).padStart(10)).join(''));
out.settings = grid;

// when the money is made
const smart = run(all), plain = steadyAt(smart.heating.mean, {}), perDay = Object.keys(plain.days).map((d) => ({ d, gain: plain.days[d]! - smart.days[d]!, cost: plain.days[d]! }));
const sorted = [...perDay].sort((a, b) => b.gain - a.gain), total = perDay.reduce((n, d) => n + d.gain, 0);
table('Verdeling over het jaar, alles samen', {
  'totaal': total, 'beste 10 dagen samen': sorted.slice(0, 10).reduce((n, d) => n + d.gain, 0), 'beste 30 dagen samen': sorted.slice(0, 30).reduce((n, d) => n + d.gain, 0),
  'dagen met meer dan 1 euro winst': perDay.filter((d) => d.gain > 1).length, 'dagen met minder dan 10 cent winst': perDay.filter((d) => d.gain < 0.1).length, 'dagen waarop het geld kostte': perDay.filter((d) => d.gain < -0.05).length
});
out.months = Object.fromEntries(Object.keys(plain.months).map((m) => [m, Math.round((plain.months[m]! - smart.months[m]!) * 10) / 10]));
console.log('\nPer maand', out.months, '\nBeste dagen', sorted.slice(0, 8).map((d) => `${d.d} ${d.gain.toFixed(2)}`).join(', '));
out.hours = bestHours(year);
console.log('\nGoedkoopste uur om water te verwarmen', out.hours);
writeFileSync(new URL('results.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
