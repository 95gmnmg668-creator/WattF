import { period, pricesOf, RULES_2027 } from './data.ts';
import { DEFAULTS, simulate, type Options } from './simulate.ts';

/** What the levels of shared/voice/programs.ts save per year, and how often each kind of day occurs. */
const LEVELS: Record<string, Partial<Options>> = {
  niets: {},
  comfort: { boiler: 'plan' },
  'apparaten wachten': { boiler: 'plan', dishwasher: 'morning', laundry: 'plan' },
  zuinig: { boiler: 'plan', dishwasher: 'morning', laundry: 'plan', heating: 'plan', band: 0.5 },
  'zo zuinig mogelijk': { boiler: 'plan', dishwasher: 'evening', laundry: 'timer', heating: 'plan', band: 1 }
};
const HOMES: [string, number | undefined, number][] = [['laatste jaar', undefined, 5], ['2025', 2025, 5], ['2024', 2024, 5], ['laatste jaar, geen panelen', undefined, 0]];

/** The same home without automations, with the thermostat set so that it is on average just as warm. Living cooler does not count as a saving. */
function equallyWarm(hours: ReturnType<typeof period>, kwp: number, mean: number) {
  let comfort = DEFAULTS.comfort;
  for (let k = 0; k < 4; k++) comfort += mean - simulate(hours, { kwp, comfort }).heating.mean;
  return simulate(hours, { kwp, comfort });
}

for (const [name, year, kwp] of HOMES) {
  const hours = period(year), usual = simulate(hours, { kwp });
  console.log(name);
  for (const [level, options] of Object.entries(LEVELS)) {
    const r = simulate(hours, { kwp, ...options }), same = options.heating ? equallyWarm(hours, kwp, r.heating.mean) : usual;
    console.log(`  ${level.padEnd(20)} bespaart ${Math.round(same.cost - r.cost)}, met kouder wonen ${Math.round(usual.cost - r.cost)}, binnen gemiddeld ${r.heating.mean.toFixed(2)}, laagste ${r.heating.lowest.toFixed(1)}`);
  }
  if (!kwp) continue;
  const days = new Map<string, typeof hours>();
  for (const h of hours) days.set(h.date, [...(days.get(h.date) ?? []), h]);
  const count = { duur: 0, zonnig: 0, gewoon: 0 };
  for (const day of days.values()) count[Math.max(...day.map((h) => pricesOf(h, RULES_2027).buy)) >= 0.4 ? 'duur' : day.filter((h) => h.radiation >= 300).length >= 3 ? 'zonnig' : 'gewoon']++;
  console.log('  dagen', count);
}
