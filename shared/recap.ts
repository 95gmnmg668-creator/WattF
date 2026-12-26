import { at as atHour, capital, energy, euro } from './format.ts';
import { HOUR, localDate, localHour, ofTheDay, startOfDay } from './time.ts';
import type { Advice, Compared, Kind, Load, PriceSlot, Recap, RecapRow } from './types.ts';

const QUARTER = HOUR / 4;

/** What passed the meter in one quarter of an hour, in kWh. `gap`: the energy is right, the moment is not certain. */
export interface Passed { start: number; imported: number; exported: number; sun: number | null; gap: boolean }

/** What is known about one device on that day. */
export interface DeviceDay {
  id: string;
  kind: Kind;
  name: string;
  /** kWh per quarter, by the start of the quarter. */
  kwh: Map<number, number>;
  /** How long it was on, for devices where that says something. */
  hours: number | null;
  runs: number | null;
  /** WattF did not follow it all day, so it may be more. */
  least: boolean;
  /** For a room with lamps or a television: name and hours. */
  long?: { name: string; hours: number }[];
}

export interface RecapInput {
  now: number;
  /** Midnight at which the day began. */
  from: number;
  passed: Passed[];
  price: (at: number) => PriceSlot | undefined;
  devices: DeviceDay[];
  advice: Advice[];
  loads: Pick<Load, 'id' | 'kwh'>[];
}

/** Below this a tip is not worth it, as for every tip. */
const WORTH = 0.1;
/** So many hours on is long, for lamps and a television. */
const LONG = 6;
/** More quarters than this with an uncertain moment, and the amount is called an estimate. */
const GAPS = 8;
const COUNT = ['geen', 'één', 'twee', 'drie', 'vier', 'vijf'];
const LAMPS = ['Een vuurtoren doet het met minder.', 'De planten vonden het gezellig, de meter ook.', 'Oefenen jullie voor Schiphol?', 'Zelfs de maan neemt weleens een nacht vrij.'];
const SCREEN = ['Was het wel een goede film?', 'De bank had ook geen pauze.', 'Hopelijk was de afloop goed.'];

/** These have an ordinary name. Others may be called anything. */
const THE: Kind[] = ['washer', 'dryer', 'dishwasher', 'oven'];

const often = (n: number) => `${COUNT[n] ?? n} ${n === 1 ? 'beurt' : 'beurten'}`;
const lasted = (hours: number) => (hours < 1 ? `${Math.max(1, Math.round(hours * 60))} min` : `${Math.floor(hours + 0.02)} uur`);

function howOf({ hours, runs, least }: DeviceDay, kwh: number): string {
  if (runs != null) return `${runs} ${runs === 1 ? 'beurt' : 'beurten'}`;
  if (hours != null) return least ? `minstens ${lasted(hours)}` : `${lasted(hours)} aan`;
  return energy(kwh);
}

/** Looks back at one whole day. null when the meter or the prices do not cover that day. */
export function recapOf({ now, from, passed, price, devices, advice, loads }: RecapInput): Omit<Recap, 'compared'> | null {
  const until = startOfDay(from + 12 * HOUR, 1), known = new Map(passed.map((q) => [q.start, q])), rate = new Map<number, number>();
  let total = 0, exported = 0, sun: number | null = 0, gaps = 0, sum = 0;
  for (let at = from; at < until; at += QUARTER) {
    const q = known.get(at), p = price(at);
    if (!q || !p) return null;
    total += q.imported * p.buy - q.exported * p.sell;
    // someone who feeds back pays for extra use what that would have brought in
    const one = q.exported > q.imported ? p.sell : p.buy;
    rate.set(at, one);
    sum += one;
    exported += q.exported;
    sun = sun == null || q.sun == null ? null : sun + q.sun * one;
    if (q.gap) gaps++;
  }
  const usual = sum / rate.size, share = new Map<string, number>();
  const rows: RecapRow[] = devices.flatMap((d) => {
    let kwh = 0, cost = 0;
    for (const [at, n] of d.kwh) { const r = rate.get(at); if (r != null) { kwh += n; cost += n * r; } }
    if (kwh > 0) share.set(d.id, cost / kwh);
    return Math.abs(cost) < 0.005 || kwh <= 0 ? [] : [{ id: d.id, name: d.name, how: howOf(d, kwh), cost, top: false }];
  }).sort((a, b) => b.cost - a.cost);
  const panels = sun != null && sun > 0.005, rest = total + (panels ? sun! : 0) - rows.reduce((n, r) => n + r.cost, 0);
  // without a reading of the panels, what they gave cannot be told apart from what is unknown
  const blind = !panels && exported > 0.05, seen = rows.length > 0;

  const byId = new Map(devices.map((d) => [d.id, d])), kindOf = (r: RecapRow) => byId.get(r.id)!.kind;
  const top = rows.find((r) => !['heatpump', 'boiler'].includes(kindOf(r)) && r.cost >= Math.max(0.25, 0.1 * total)), warm = rows.find((r) => kindOf(r) === 'heatpump');
  let title = seen ? 'Een dag zonder uitschieters.' : 'Dit kostte je stroom.', text = seen ? '' : 'Heb ik je apparaten een dag gevolgd, dan staat hier wat ze kostten.';
  if (top) {
    const { runs, kind, name: own } = byId.get(top.id)!, name = THE.includes(kind) ? `De ${own.toLowerCase()}` : own, paid = share.get(top.id)! / usual;
    const when = runs && usual > 0 ? (paid > 1.15 ? ', vooral in dure uren' : paid < 0.85 ? ', vooral in goedkope uren' : '') : '';
    title = runs && runs > 1 ? `${name} had het druk.` : kind === 'lights' ? 'Er brandde veel licht.' : `${name} sprong eruit.`;
    text = `${capital(runs ? `${often(runs)}${runs > 1 ? ', samen' : ','}` : `${top.how},`)} ± ${euro(top.cost)}${when}.`;
    top.top = true;
  } else if (warm && warm.cost >= 0.4 * total) {
    title = 'Vooral de verwarming had werk.';
    text = `${capital(warm.how)}, ± ${euro(warm.cost)}.`;
    warm.top = true;
  }

  const tips = devices.flatMap((d) => {
    const id = d.kind === 'dishwasher' ? 'dishwasher' : d.id, a = advice.find((x) => x.id === id), load = loads.find((l) => l.id === id), paid = share.get(d.id);
    if (!d.runs || !a || !load || paid == null || (a.bestAt != null && a.bestAt >= startOfDay(now, 1))) return [];
    return [{ name: a.name, at: a.bestAt, gain: paid * load.kwh - a.costBest }];
  }).sort((a, b) => b.gain - a.gain);
  const tip = tips[0] && tips[0].gain >= WORTH - 1e-9 ? tips[0] : null;

  const long = devices.flatMap((d) => (d.long ?? []).map((l) => ({ ...l, kind: d.kind, least: d.least }))).filter((l) => l.hours >= LONG).sort((a, b) => b.hours - a.hours)[0];
  return {
    date: localDate(from), total, measured: gaps <= GAPS, title, text, rows,
    sun: panels ? -sun! : null,
    rest: blind || Math.abs(rest) >= 0.005 ? { name: blind ? 'Overig, min je zon' : 'Overig', cost: rest } : null,
    tip: tip && `Zet je ${tip.name} ${tip.at == null ? 'nu' : atHour(tip.at, now)} aan. Dat scheelt ± ${euro(tip.gain)} per beurt met gisteren.`,
    long: long ? `${long.name}${long.kind === 'lights' ? ', licht' : ''} ${long.least ? 'minstens ' : ''}${lasted(long.hours)} aan. ${ofTheDay(long.kind === 'lights' ? LAMPS : SCREEN, from)}` : null,
    partial: devices.some((d) => d.least)
  };
}

/** Before this hour there is too little to compare. */
const EARLY = 6;
/** A difference counts from a tenth, and not over next to nothing. */
const differs = (a: number, b: number, least: number) => (Math.abs(a - b) <= Math.max(least, 0.1 * Math.abs(b)) ? 0 : Math.sign(a - b));

interface Days { now: number; /** The quarters of those days. */ today: Passed[]; yesterday: Passed[]; price: (at: number) => PriceSlot | undefined }

/** Today until now next to yesterday until the same time. */
export function compareOf(days: Days): Compared | 'missed' | null {
  if (localHour(days.now) < EARLY) return null;
  // an inverter in the cloud is up to half an hour behind; stopping there tells what the house really used
  const read = Math.max(...days.today.filter((q) => q.sun != null).map((q) => q.start + QUARTER)), late = read < days.now && days.now - read <= HOUR ? compareUntil({ ...days, now: read }) : null;
  return late && late !== 'missed' && late.home ? late : compareUntil(days);
}

function compareUntil({ now, today, yesterday, price }: Days): Compared | 'missed' {
  const hour = localHour(now);
  let gaps = 0, home = true, fedBack = false;
  /** `part`: how much of a quarter counts. */
  const add = (from: number, until: number, passed: Passed[], part: (at: number) => number) => {
    const known = new Map(passed.map((q) => [q.start, q]));
    let cost = 0, net = 0, used = 0;
    for (let at = from; at < until; at += QUARTER) {
      const share = part(at), q = known.get(at), p = price(at);
      if (!share) continue;
      if (!q && at + QUARTER > now) continue;
      // energy from an interruption around midnight or around the end may belong to the other side
      if (!q || !p || (q.gap && (at === from || share < 1))) return null;
      cost += share * (q.imported * p.buy - q.exported * p.sell);
      net += share * q.imported;
      used += share * (q.imported - q.exported + (q.sun ?? 0));
      home &&= q.sun != null;
      fedBack ||= q.exported > 0.01;
      if (q.gap) gaps++;
    }
    return { cost, net, used };
  };
  const midnight = startOfDay(now), before = startOfDay(now, -1), a = add(midnight, now, today, () => 1);
  // by the clock, also when one of the days has 23 or 25 hours
  const b = add(before, midnight, yesterday, (at) => Math.max(0, Math.min(1, (hour - localHour(at)) * 4)));
  if (!a || !b) return 'missed';
  const kwh = home ? [a.used, b.used] as const : [a.net, b.net] as const, more = differs(...kwh, 0.3), dearer = differs(a.cost, b.cost, 0.1);
  const verb = home ? 'verbruikt' : 'van het net gehaald', money = dearer > 0 ? 'duurder' : 'goedkoper';
  const text = !more ? (dearer ? `Ongeveer evenveel ${verb} als gisteren, maar ${money}.` : `Ongeveer evenveel ${verb} als gisteren.`)
    : `${more > 0 ? 'Meer' : 'Minder'} ${verb} dan gisteren${dearer === -more ? `, maar wel ${money}` : ''}.`;
  return { until: now, today: { cost: a.cost, kwh: kwh[0] }, yesterday: { cost: b.cost, kwh: kwh[1] }, home, fedBack, measured: gaps <= GAPS, text };
}
