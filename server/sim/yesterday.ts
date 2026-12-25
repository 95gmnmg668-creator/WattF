import type { DeviceDay, Passed } from '../../shared/recap.ts';
import { HOUR, startOfDay } from '../../shared/time.ts';
import type { Device, Kind } from '../../shared/types.ts';
import { EXAMPLES, exampleSun, houseAt } from './house.ts';

const QUARTER = HOUR / 4;
/** What ran yesterday in the imagined household, on top of its usual use: from, to and kW. All made up. */
const RUNS: Partial<Record<Kind, [from: number, to: number, kw: number][]>> = {
  dryer: [[17, 18.5, 1.2], [19, 20.5, 1.2]], dishwasher: [[20.5, 22.5, 0.5]], boiler: [[5, 6, 2], [23, 24, 1.4]]
};

/** The day before in the imagined household: the same as today, plus some appliances that ran. */
export function imaginedYesterday(now: number, day: string | null, devices: Pick<Device, 'id' | 'kind' | 'name'>[]): { from: number; passed: Passed[]; devices: DeviceDay[] } {
  const example = EXAMPLES[day ?? 'gewoon'] ?? EXAMPLES.gewoon!, from = startOfDay(now, -1), until = startOfDay(now), passed: Passed[] = [];
  const of = (kind: Kind): DeviceDay | null => {
    const d = devices.find((x) => x.kind === kind);
    return d ? { id: d.id, kind, name: kind === 'lights' ? 'Lampen' : d.name, kwh: new Map(), hours: null, runs: null, least: false } : null;
  };
  const all = { heatpump: of('heatpump'), lights: of('lights'), tv: of('tv'), dryer: of('dryer'), dishwasher: of('dishwasher'), boiler: of('boiler') }, rooms = new Map<string, number>();
  let lit = 0, watched = 0;
  for (let at = from; at < until; at += QUARTER) {
    const hour = (at - from) / HOUR, h = houseAt(hour, { temperature: example.temperature, sun: exampleSun(example, hour) }), on = h.rooms.filter((r) => r.on);
    let use = h.use;
    const add = (d: DeviceDay | null, kw: number) => { if (kw > 0) d?.kwh.set(at, kw / 4); };
    add(all.heatpump, h.heat);
    add(all.lights, on.reduce((n, r) => n + r.lamps * 0.009, 0));
    add(all.tv, h.tv ? 0.1 : 0);
    for (const r of on) rooms.set(r.name, (rooms.get(r.name) ?? 0) + 0.25);
    if (on.length) lit += 0.25;
    if (h.tv) watched += 0.25;
    for (const kind of ['dryer', 'dishwasher', 'boiler'] as const) for (const [a, b, kw] of RUNS[kind]!) if (hour >= a && hour < b) { add(all[kind], kw); use += kw; }
    const net = (use - h.sun) / 4;
    passed.push({ start: at, imported: Math.max(0, net), exported: Math.max(0, -net), sun: h.sun / 4, gap: false });
  }
  if (all.lights) Object.assign(all.lights, { hours: lit, long: [...rooms].map(([name, hours]) => ({ name, hours })) });
  if (all.tv) Object.assign(all.tv, { hours: watched });
  if (all.dryer) all.dryer.runs = RUNS.dryer!.length;
  if (all.dishwasher) all.dishwasher.runs = RUNS.dishwasher!.length;
  return { from, passed, devices: Object.values(all).filter((d) => d != null) };
}
