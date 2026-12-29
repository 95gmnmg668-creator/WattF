import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { AircoMode, Fan, Report } from '../../shared/types.ts';
import type { TokenStore } from '../tokens.ts';
import { login, onectaSession, type OnectaOptions } from './onecta-session.ts';
import type { Adapter } from './types.ts';

/**
 * Where the browser lands after the login. Nothing of WattF runs there: someone copies the address with the code from the
 * browser. Daikin refuses localhost. The code works once, for a few minutes, and only together with the client secret.
 */
export const REDIRECT = 'https://example.com/';
/** Daikin has no narrower right than this one, which also allows changes. What WattF does with it is up to WattF: it only looks, until someone turns on operating in the settings. */
const SCOPE = 'openid onecta:basic.integration offline_access';

/** Login in the browser at Daikin itself, so no password ever reaches WattF. */
export async function pairOnecta(options: OnectaOptions, tokens: TokenStore, ask: (question: string) => Promise<string>) {
  const state = randomUUID();
  console.log(`Open deze link, log in met het account van je Onecta-app en geef toestemming:\n${options.login}/authorize?${new URLSearchParams({ response_type: 'code', client_id: options.clientId, redirect_uri: REDIRECT, scope: SCOPE, state }).toString().replaceAll('+', '%20')}`);
  const pasted = (await ask('Je komt uit op een pagina van example.com. Kopieer het hele adres uit de adresbalk en plak het hier: ')).trim();
  const values = URL.canParse(pasted) ? new URL(pasted).searchParams : new URLSearchParams();
  if (values.get('error')) throw new Error('Daikin gaf geen toestemming');
  const code = values.get('code');
  if (!code) throw new Error('in dit adres staat geen code. Kopieer het hele adres, het begint met https://example.com');
  if (values.get('state') !== state) throw new Error('dit adres hoort bij een eerdere poging');
  const token = await login(options, { grant_type: 'authorization_code', code, redirect_uri: REDIRECT });
  if (!token) throw new Error('Daikin weigert de code. Hij is maar een paar minuten geldig. Klopt het Client Secret?');
  tokens.set('onecta', token);
}

const value = <T extends z.ZodType>(of: T) => z.object({ value: of });
const gateways = z.array(z.object({ id: z.string().default(''), deviceModel: z.string().default(''), isCloudConnectionUp: value(z.boolean()).optional(), managementPoints: z.array(z.looseObject({ managementPointType: z.string() })).default([]) }));
const setpoint = z.object({ value: z.number(), settable: z.boolean().default(false), minValue: z.number().optional(), maxValue: z.number().optional(), stepValue: z.number().positive().optional() });
type Setpoint = z.infer<typeof setpoint>;
const tank = z.object({
  onOffMode: value(z.string()).optional(),
  heatupMode: value(z.string()).optional(),
  sensoryData: value(z.object({ tankTemperature: value(z.number()).optional() })).optional(),
  temperatureControl: value(z.object({ operationModes: z.object({ heating: z.object({ setpoints: z.object({ domesticHotWaterTemperature: setpoint.optional() }) }).optional() }) })).optional()
});

/**
 * How far WattF goes, within what Daikin allows. Water below 50 °C is where legionella grows, see docs/bedienen.md. The
 * others are a choice: comfortable, and no heating on or off by a typing error.
 */
const BOUNDS = { tank: { min: 50, max: 60 }, home: { min: 16, max: 23 }, airco: { min: 16, max: 30 } };

/** The temperatures someone may choose, or undefined when Daikin does not let anyone change it now. */
export function rangeOf(set: Setpoint, part: Part): Report['range'] {
  const { min, max } = BOUNDS[part], step = set.stepValue ?? (part === 'tank' ? 1 : 0.5);
  const lowest = Math.max(min, set.minValue ?? min), highest = Math.min(max, set.maxValue ?? max);
  return set.settable && lowest < highest ? { min: lowest, max: highest, step } : undefined;
}

const aim = (report: Report, set: Setpoint, part: Part) => {
  report.target = set.value;
  report.adjustable = set.settable;
  const range = rangeOf(set, part);
  if (range) report.range = range;
};

const perMonth = z.object({ m: z.array(z.number().nullable()).length(24) });
const months = z.object({ consumptionData: value(z.object({ electrical: z.object({ heating: perMonth.optional().catch(undefined), cooling: perMonth.optional().catch(undefined) }) })) });
/** What the device used per month, last year and this year. Left out when Daikin does not tell. */
function monthsOf(point: unknown): Pick<Report, 'months'> {
  const { heating, cooling } = months.safeParse(point).data?.consumptionData.value.electrical ?? {};
  return heating || cooling ? { months: { ...(heating && { heating: heating.m }), ...(cooling && { cooling: cooling.m }) } } : {};
}

const usage = z.object({ consumptionData: value(z.object({ electrical: z.record(z.string(), z.object({ d: z.array(z.number().nullable()) }).partial()) }).partial()) });
/**
 * What the device used yesterday. `d` holds twelve blocks of two hours of yesterday and then twelve of today, in whole kWh for
 * a heat pump, for each thing it does. Left out when Daikin does not tell: not every model measures this.
 */
function yesterdayOf(point: unknown): Pick<Report, 'yesterday'> {
  const days = Object.values(usage.safeParse(point).data?.consumptionData.value.electrical ?? {}).flatMap((e) => (e.d?.length === 24 ? [e.d.slice(0, 12)] : []));
  if (!days.length) return {};
  return { yesterday: Array.from({ length: 12 }, (_, i) => (days.some((d) => d[i] == null) ? null : days.reduce((n, d) => n + d[i]!, 0))) };
}

const HEATS: Record<string, Report['heats']> = { reheatOnly: 'always', scheduleOnly: 'schedule', reheatSchedule: 'both' };

/** The heat pump is the one with the hot water tank. An air conditioner in the same account has a climate control too. */
function pointOf(body: unknown, type: string) {
  const pump = gateways.parse(body).find((g) => g.managementPoints.some((p) => p.managementPointType === 'domesticHotWaterTank'));
  if (!pump) throw new Error('geen boiler gevonden. Is dit het account van je Onecta-app?');
  // Daikin then still gives the last values it knew
  if (pump.isCloudConnectionUp?.value === false) throw new Error('Daikin kan de warmtepomp niet bereiken');
  return pump.managementPoints.find((p) => p.managementPointType === type);
}

const climate = z.object({
  onOffMode: value(z.string()).optional(),
  operationMode: value(z.string()).optional(),
  sensoryData: value(z.object({ roomTemperature: value(z.number()).optional(), outdoorTemperature: value(z.number()).optional() })).optional(),
  temperatureControl: value(z.object({ operationModes: z.record(z.string(), z.object({ setpoints: z.object({ roomTemperature: setpoint.optional() }).optional() })) })).optional()
});

/** The room with the thermostat. Daikin only knows its temperature when the heat pump is controlled by the room, not by the water. */
export function parseHome(body: unknown): Report {
  const point = pointOf(body, 'climateControl');
  if (!point) throw new Error('geen verwarming gevonden');
  const { onOffMode, operationMode, sensoryData, temperatureControl } = climate.parse(point), mode = operationMode?.value ?? '', off = onOffMode?.value === 'off';
  const report: Report = { activity: off ? 'off' : onOffMode ? 'on' : 'unknown', temperature: sensoryData?.value.roomTemperature?.value, outside: sensoryData?.value.outdoorTemperature?.value, ...yesterdayOf(point), ...monthsOf(point) };
  // while cooling the target means something else, and the advice about heating does not apply
  const set = !off && (mode === 'auto' || mode.startsWith('heating')) ? temperatureControl?.value.operationModes[mode]?.setpoints?.roomTemperature : undefined;
  if (set) aim(report, set, 'home');
  return report;
}

export function parseTank(body: unknown): Report {
  const point = pointOf(body, 'domesticHotWaterTank'), { onOffMode, heatupMode, sensoryData, temperatureControl } = tank.parse(point);
  const set = temperatureControl?.value.operationModes.heating?.setpoints.domesticHotWaterTemperature, off = onOffMode?.value === 'off';
  const report: Report = { activity: off ? 'off' : onOffMode ? 'on' : 'unknown', temperature: sensoryData?.value.tankTemperature?.value, ...yesterdayOf(point), ...monthsOf(point) };
  // without heating there is no temperature to wait for
  if (set && !off) aim(report, set, 'tank');
  const heats = heatupMode && HEATS[heatupMode.value];
  if (heats && !off) report.heats = heats;
  return report;
}

const MODES: Report['mode'][] = ['heating', 'cooling', 'auto', 'dry', 'fanOnly'];
const ASKABLE: AircoMode[] = ['heating', 'cooling', 'fanOnly'];

const level = z.object({ value: z.number(), settable: z.boolean().default(false), minValue: z.number().int(), maxValue: z.number().int() });
const speed = z.object({ currentMode: z.object({ value: z.string(), settable: z.boolean().default(false), values: z.array(z.string()).default([]) }), modes: z.object({ fixed: level.optional() }).optional() });
const air = z.object({
  fanControl: value(z.object({ operationModes: z.record(z.string(), z.object({ fanSpeed: speed.optional() })) })).optional().catch(undefined),
  streamerMode: z.object({ value: z.enum(['on', 'off']), settable: z.boolean().default(false) }).optional().catch(undefined)
});

/** How hard it blows in this mode, and what else Daikin allows there. Every mode has its own. */
function fanOf(point: unknown, mode: string | undefined): NonNullable<Target['fan']> | undefined {
  const found = air.safeParse(point).data?.fanControl?.value.operationModes[mode ?? '']?.fanSpeed;
  if (!found) return undefined;
  const { currentMode: { value: now, values, settable }, modes } = found, fixed = modes?.fixed;
  const levels = fixed?.settable && fixed.maxValue - fixed.minValue < 10 ? Array.from({ length: Math.max(0, fixed.maxValue - fixed.minValue + 1) }, (_, i) => fixed.minValue + i) : [];
  const can: Fan[] = [...(['auto', 'quiet'] as const).filter((m) => settable && values.includes(m)), ...(now === 'fixed' || (settable && values.includes('fixed')) ? levels : [])];
  const current = now === 'auto' || now === 'quiet' ? now : now === 'fixed' ? fixed?.value : undefined;
  return current == null ? undefined : { now: current, can, path: `/operationModes/${mode}/fanSpeed` };
}

/** An air conditioner that is offline may come without its climate control, and an air purifier has one too. Both show in the model. */
const isAirco = (g: z.infer<typeof gateways>[number]) => /^dx/i.test(g.deviceModel);

/** The air conditioners in the account, with the name someone gave them in the Onecta app. */
export function aircosIn(body: unknown): { gateway: string; name: string }[] {
  const named = z.object({ name: value(z.string()).optional() });
  return gateways.parse(body).filter((g) => g.id && isAirco(g)).map((g) => ({ gateway: g.id, name: named.safeParse(g.managementPoints.find((p) => p.managementPointType === 'climateControl')).data?.name?.value.trim() ?? '' }));
}

export function parseAirco(body: unknown, gateway?: string): Report {
  const found = gateways.parse(body).find((g) => g.id === gateway), point = found?.managementPoints.find((p) => p.managementPointType === 'climateControl');
  if (!found) throw new Error('deze airco staat niet meer in je Onecta-app');
  // Daikin then still gives the last values it knew, so none of them count
  if (found.isCloudConnectionUp?.value === false) return { activity: 'offline' };
  if (!point) throw new Error('geen gegevens van deze airco');
  const { onOffMode, operationMode, sensoryData, temperatureControl } = climate.parse(point), on = onOffMode?.value === 'on', mode = MODES.find((m) => m === operationMode?.value);
  const report: Report = { activity: on ? 'on' : onOffMode ? 'off' : 'unknown', temperature: sensoryData?.value.roomTemperature?.value, outside: sensoryData?.value.outdoorTemperature?.value, ...yesterdayOf(point), ...monthsOf(point) };
  const set = mode && temperatureControl?.value.operationModes[mode]?.setpoints?.roomTemperature;
  if (on && mode) report.mode = mode;
  if (on && set) aim(report, set, 'airco');
  const can = z.object({ operationMode: z.object({ values: z.array(z.string()) }) }).safeParse(point).data?.operationMode.values, fan = on ? fanOf(point, mode) : undefined, streamer = air.safeParse(point).data?.streamerMode;
  if (can) report.modes = ASKABLE.filter((m) => can.includes(m));
  if (fan && fan.can.length > 1) report.fan = { now: fan.now, can: fan.can };
  if (streamer) report.purifies = streamer.value === 'on';
  return report;
}

const PARTS = { tank: parseTank, home: parseHome, airco: parseAirco };
/** Which device out of the one answer that Daikin gives about all of them. */
export type Part = keyof typeof PARTS;

/** Where one device stands in the answer, for a command to it. */
export interface Target {
  gateway: string;
  /** How Daikin names the part that takes the command. */
  point: string;
  /** false when Daikin has no connection to the device. */
  up: boolean;
  on: { value: boolean; settable: boolean } | null;
  /** What it does while it is on: heating, cooling and so on. `can` is empty when Daikin does not say what is possible. */
  mode?: { value: string; settable: boolean; can: string[] };
  /** null when there is no temperature to set now, for example because it is off. */
  set: (Setpoint & { path: string }) | null;
  /** Air conditioner only, while it is on. */
  fan?: { now: Fan; can: Fan[]; path: string };
  /** Air conditioner only: the part that cleans the air. Left out for a model without one. */
  purifier?: { on: boolean; settable: boolean };
  /** Boiler only: how warm the water is. */
  water?: number;
}

/** null when the device is no longer in the account. */
export function targetIn(body: unknown, part: Part, gateway?: string): Target | null {
  const wanted = part === 'tank' ? 'domesticHotWaterTank' : 'climateControl';
  const found = gateways.parse(body).find((g) => (part === 'airco' ? g.id === gateway : g.managementPoints.some((p) => p.managementPointType === 'domesticHotWaterTank')));
  const raw = found?.managementPoints.find((p) => p.managementPointType === wanted);
  if (!found) return null;
  const up = found.isCloudConnectionUp?.value !== false;
  if (!raw) return { gateway: found.id, point: '', up, on: null, set: null };
  const { embeddedId, onOffMode, operationMode: does } = z.object({ embeddedId: z.string(), operationMode: z.object({ value: z.string(), settable: z.boolean().default(false), values: z.array(z.string()).default([]) }).optional(), onOffMode: z.object({ value: z.string(), settable: z.boolean().default(false) }).optional() }).parse(raw);
  const on = onOffMode ? { value: onOffMode.value === 'on', settable: onOffMode.settable } : null, base = { gateway: found.id, point: embeddedId, up, on, ...(does && { mode: { value: does.value, settable: does.settable, can: does.values } }) };
  if (part === 'tank') {
    const { sensoryData, temperatureControl } = tank.parse(raw), set = temperatureControl?.value.operationModes.heating?.setpoints.domesticHotWaterTemperature;
    return { ...base, water: sensoryData?.value.tankTemperature?.value, set: set && on?.value ? { ...set, path: '/operationModes/heating/setpoints/domesticHotWaterTemperature' } : null };
  }
  const { operationMode, temperatureControl } = climate.parse(raw), mode = operationMode?.value ?? '', set = temperatureControl?.value.operationModes[mode]?.setpoints?.roomTemperature;
  // the same rule as for reading: while the heat pump cools, this is not the temperature on the screen
  const counts = on?.value && (part === 'airco' || mode === 'auto' || mode.startsWith('heating'));
  const fan = part === 'airco' && on?.value ? fanOf(raw, mode) : undefined, streamer = part === 'airco' ? air.safeParse(raw).data?.streamerMode : undefined;
  return { ...base, ...(fan && { fan }), ...(streamer && { purifier: { on: streamer.value === 'on', settable: streamer.settable } }), set: set && counts ? { ...set, path: `/operationModes/${mode}/setpoints/roomTemperature` } : null };
}

const EVERY = 15 * 60_000;

/** A part of a Daikin installation, through the Onecta cloud. Only asks: what changes something is in server/control/onecta.ts. */
export function onecta(options: OnectaOptions & { part?: Part; gateway?: string }, tokens: TokenStore): Adapter {
  const session = onectaSession(options, tokens), parse = PARTS[options.part ?? 'tank'];
  // Daikin allows 200 requests a day for all its devices together. This takes 96 at most.
  return { via: 'Daikin Onecta', everyMs: EVERY, read: async () => parse(await session.ask(), options.gateway) };
}

/** Asks Daikin which air conditioners there are. */
export const findAircos = async (options: OnectaOptions, tokens: TokenStore) => aircosIn(await onectaSession(options, tokens).ask());
