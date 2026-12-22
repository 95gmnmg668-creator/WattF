import type { DayPlan } from '../dayplan.ts';
import { HOUR, localHour } from '../time.ts';
import type { Device, Kind, State, WeatherHour } from '../types.ts';
import { outlook, type Outlook } from './outlook.ts';
import { sayDegrees, sayTime } from './speak.ts';
import type { DayKind, Level } from './understand.ts';

/** One thing that would change in the house. `person` steps need hands: WattF can only remind. */
export interface Step { device: string; name: string; kind: Kind; what: string; by: 'wattf' | 'person'; at: number | null; gain: number | null; timer?: boolean }
export interface Program { id: 'zon' | 'piek' | 'nacht' | 'warmte' | 'rust'; name: string; why: string; steps: Step[]; gain: number; known: boolean }

/** Proposal, to be decided with the user: from what saving waiting is worth it, and how much cooler it may get. */
export const LEVELS: Record<Level, { name: string; worth: number | null; cooler: number; means: string }> = {
  comfort: { name: 'Comfort', worth: 0.5, cooler: 0, means: 'Ik laat je alleen wachten als het veel scheelt.' },
  zuinig: { name: 'Zuinig', worth: 0.1, cooler: 0.5, means: 'Ik laat je vaker wachten. Tijdens een piek mag het een halve graad koeler.' },
  streng: { name: 'Zo zuinig mogelijk', worth: 0.03, cooler: 1, means: 'Ik laat je altijd wachten. Tijdens een piek mag het een graad koeler.' }
};

/** A favourite level per kind of day. Without one WattF waits when the app would advise it, and leaves the heating alone. */
export type Favourites = Partial<Record<DayKind, Level>>;
export const DAY_KINDS: Record<DayKind, { name: string; plural: string }> = {
  peak: { name: 'een dure dag', plural: 'dure dagen' }, sun: { name: 'een zonnige dag', plural: 'zonnige dagen' }, plain: { name: 'een gewone dag', plural: 'gewone dagen' }
};
/** A peak decides more than sun does: that is where the money goes. */
export const kindOf = (view: Outlook): DayKind => (view.peak ? 'peak' : view.sunny && view.sunny.end - view.sunny.start >= 3 * HOUR ? 'sun' : 'plain');

/** Kinds that WattF could one day start by itself. The washing machine and dryer in WattF's home are not smart. */
const STARTS: Kind[] = ['dishwasher', 'boiler'];
/** Ordinary machines often have a delay timer of their own, so a moment at night is possible without staying up. */
const atNight = (ms: number) => localHour(ms) < 7 || localHour(ms) >= 23;
/** Nobody notices when the water is heated, so the boiler moves on every level, from this saving on. */
const UNNOTICED = 0.05;
const reachable = (d: Device) => d.availability === 'live';

/** Plans hot water and heating with this many degrees of play. null when the home's heat is unknown. */
export type Warmth = (band: number) => DayPlan | null;

export function stepsFor(level: Level | null, state: State, warmth?: Warmth): Step[] {
  const { now, plan, devices } = state, { worth, cooler } = level ? LEVELS[level] : { worth: null, cooler: 0 }, steps: Step[] = [], heat = warmth?.(cooler) ?? null;
  for (const a of plan.advice) {
    const device = devices.find((d) => d.id === a.id || (a.id === 'dishwasher' && d.kind === 'dishwasher'));
    // the day plan knows how much hot water is left, the simple advice does not
    if (heat && device?.kind === 'boiler') continue;
    if (!device || a.bestAt == null || a.bestAt <= now || !(device.kind === 'boiler' ? a.gain >= UNNOTICED : worth == null ? a.wait : a.gain >= worth)) continue;
    steps.push({ device: device.id, name: device.name, kind: device.kind, by: STARTS.includes(device.kind) && reachable(device) ? 'wattf' : 'person', at: a.bestAt, gain: a.gain,
      what: device.kind === 'boiler' ? `pas ${sayTime(a.bestAt, now)} opwarmen` : `${sayTime(a.bestAt, now)} starten`, timer: device.kind === 'washer' && atNight(a.bestAt) });
  }
  const lights = devices.find((d) => d.kind === 'lights' && reachable(d)), lit = lights?.report.rooms?.filter((r) => r.on) ?? [];
  if (lights && level !== 'comfort' && state.lights && plan.mood !== 'use') {
    const rooms = lit.filter((r) => state.lights!.roomIds.includes(r.id)), kw = rooms.reduce((n, r) => n + r.watts, 0) / 1000, price = plan.ring[0]?.price;
    if (rooms.length) steps.push({ device: lights.id, name: `Licht in ${rooms.map((r) => r.name).join(' en ')}`, kind: 'lights', by: 'wattf', at: null, gain: price == null ? null : kw * price, what: 'uit' });
  }
  const boiler = devices.find((d) => d.kind === 'boiler' && reachable(d)), heating = heat?.steps.filter((s) => s.device === 'boiler') ?? [];
  const gainOf = (id: string) => heat!.steps.filter((s) => s.device === id).reduce((n, s) => n + s.saving, 0);
  if (boiler && heating[0] && gainOf('boiler') >= UNNOTICED) {
    const at = heating[0].start;
    steps.push({ device: boiler.id, name: boiler.name, kind: 'boiler', by: 'wattf', at: at <= now ? null : at, gain: gainOf('boiler'), what: at <= now ? 'nu opwarmen' : `pas ${sayTime(at, now)} opwarmen` });
  }
  const pump = devices.find((d) => d.kind === 'heatpump' && reachable(d)), degree = cooler === 1 ? 'een graad' : 'een halve graad';
  if (pump && cooler && heat) {
    const rest = heat.steps.find((s) => s.device === 'heating' && s.action === 'rest');
    if (rest) steps.push({ device: pump.id, name: pump.name, kind: 'heatpump', by: 'wattf', at: rest.start <= now ? null : rest.start, gain: gainOf('heating'), what: `op dure uren tot ${degree} koeler` });
  } else if (pump && cooler && plan.peak && pump.report.target != null) {
    // what this saves depends on how fast the house cools down, which has not been measured
    steps.push({ device: pump.id, name: pump.name, kind: 'heatpump', by: 'wattf', at: plan.peak.active ? null : plan.peak.start, gain: null, what: `tijdens de piek ${degree} lager` });
  }
  return steps.sort((a, b) => (b.gain ?? 0) - (a.gain ?? 0));
}

/** Programs that suit the coming 24 hours, the most rewarding one first. */
export function programs(state: State, weather: WeatherHour[], level: Level | null = null, warmth?: Warmth): Program[] {
  const { now, plan } = state, view = outlook(now, now + 24 * HOUR, state.prices, weather);
  if (!view) return [];
  const steps = stepsFor(level, state, warmth), waiting = steps.filter((s) => s.at != null && s.gain != null), total = (list: Step[]) => list.reduce((n, s) => n + (s.gain ?? 0), 0);
  const known = view.known, list: Program[] = [], add = (p: Omit<Program, 'gain' | 'known'>) => list.push({ ...p, gain: total(p.steps), known });

  if (plan.peak) add({ id: 'piek', name: 'Piek ontwijken', steps: steps.filter((s) => s.kind !== 'lights'),
    why: plan.peak.active ? `Stroom is nu duur, tot ${sayTime(plan.peak.end, now)}.` : `${capital(sayTime(plan.peak.start, now))} wordt stroom duur.` });
  if (view.sunny && (plan.mood === 'use' || view.sunny.start > now)) {
    const inSun = waiting.filter((s) => s.at! >= view.sunny!.start && s.at! < view.sunny!.end);
    if (plan.mood === 'use' || inSun.length) add({ id: 'zon', name: 'Zon benutten', steps: inSun, why: plan.mood === 'use' ? 'Je hebt nu zon over.' : `${capital(sayTime(view.sunny.start, now))} komt de zon erbij.` });
  }
  const night = waiting.filter((s) => atNight(s.at!));
  if (night.length && plan.mood !== 'use') add({ id: 'nacht', name: 'Nacht benutten', steps: night, why: 'Vannacht is stroom goedkoper dan nu.' });
  if (plan.peak && !plan.peak.active && plan.peak.start - now >= 2 * HOUR && view.coldest != null && view.coldest < 5) {
    const pump = state.devices.find((d) => d.kind === 'heatpump' && reachable(d));
    if (pump) add({ id: 'warmte', name: 'Vooruit warmen', why: `Het wordt ${sayDegrees(view.coldest)}, en er komt een piek. Vooraf wordt het een halve graad warmer.`, steps: [{ device: pump.id, name: pump.name, kind: 'heatpump', by: 'wattf', at: plan.peak.start - 2 * HOUR, gain: null, what: 'voor de piek een halve graad warmer' }] });
  }
  if (!list.some((p) => p.steps.length || p.id === 'zon')) return [{ id: 'rust', name: 'Niets doen', why: plan.peak ? 'Er is niets dat je beter kunt verschuiven.' : 'De prijs verschilt weinig.', steps: [], gain: 0, known }];
  return list.filter((p) => p.steps.length || p.id === 'zon').sort((a, b) => b.gain - a.gain);
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
