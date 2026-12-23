import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Report } from '../../shared/types.ts';
import type { Token, TokenStore } from '../tokens.ts';
import type { Adapter } from './types.ts';

export interface OnectaOptions { clientId: string; clientSecret: string; base: string; login: string }

/**
 * Where the browser lands after the login. Nothing of WattF runs there: someone copies the address with the code from the
 * browser. Daikin refuses localhost. The code works once, for a few minutes, and only together with the client secret.
 */
export const REDIRECT = 'https://example.com/';
/** Daikin has no narrower right than this one, which also allows changes. That WattF only looks is up to the code below. */
const SCOPE = 'openid onecta:basic.integration offline_access';

const answer = z.object({ access_token: z.string(), refresh_token: z.string(), expires_in: z.number() });

async function login(options: OnectaOptions, form: Record<string, string>): Promise<Token | null> {
  const body = new URLSearchParams({ ...form, client_id: options.clientId, client_secret: options.clientSecret });
  const res = await fetch(`${options.login}/token`, { method: 'POST', body, signal: AbortSignal.timeout(15_000) });
  if (res.status === 400 || res.status === 401) return null;
  if (!res.ok) throw new Error(`inloggen bij Daikin mislukt, status ${res.status}`);
  const t = answer.parse(await res.json());
  return { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000 };
}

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
const setpoint = z.object({ value: z.number(), settable: z.boolean().default(false) });
const tank = z.object({
  onOffMode: value(z.string()).optional(),
  heatupMode: value(z.string()).optional(),
  sensoryData: value(z.object({ tankTemperature: value(z.number()).optional() })).optional(),
  temperatureControl: value(z.object({ operationModes: z.object({ heating: z.object({ setpoints: z.object({ domesticHotWaterTemperature: setpoint.optional() }) }).optional() }) })).optional()
});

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
  const report: Report = { activity: off ? 'off' : onOffMode ? 'on' : 'unknown', temperature: sensoryData?.value.roomTemperature?.value, outside: sensoryData?.value.outdoorTemperature?.value };
  // while cooling the target means something else, and the advice about heating does not apply
  const set = !off && (mode === 'auto' || mode.startsWith('heating')) ? temperatureControl?.value.operationModes[mode]?.setpoints?.roomTemperature : undefined;
  if (set) { report.target = set.value; report.adjustable = set.settable; }
  return report;
}

export function parseTank(body: unknown): Report {
  const { onOffMode, heatupMode, sensoryData, temperatureControl } = tank.parse(pointOf(body, 'domesticHotWaterTank'));
  const set = temperatureControl?.value.operationModes.heating?.setpoints.domesticHotWaterTemperature, off = onOffMode?.value === 'off';
  const report: Report = { activity: off ? 'off' : onOffMode ? 'on' : 'unknown', temperature: sensoryData?.value.tankTemperature?.value };
  // without heating there is no temperature to wait for
  if (set && !off) { report.target = set.value; report.adjustable = set.settable; }
  const heats = heatupMode && HEATS[heatupMode.value];
  if (heats && !off) report.heats = heats;
  return report;
}

const MODES: Report['mode'][] = ['heating', 'cooling', 'auto', 'dry', 'fanOnly'];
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
  const report: Report = { activity: on ? 'on' : onOffMode ? 'off' : 'unknown', temperature: sensoryData?.value.roomTemperature?.value, outside: sensoryData?.value.outdoorTemperature?.value };
  const set = mode && temperatureControl?.value.operationModes[mode]?.setpoints?.roomTemperature;
  if (on && mode) report.mode = mode;
  if (on && set) { report.target = set.value; report.adjustable = set.settable; }
  return report;
}

const PARTS = { tank: parseTank, home: parseHome, airco: parseAirco };
/** Which device out of the one answer that Daikin gives about all of them. */
export type Part = keyof typeof PARTS;

const EVERY = 15 * 60_000;
type Ask = () => Promise<unknown>;
const sessions = new WeakMap<TokenStore, Map<string, Ask>>();

/** A part of a Daikin installation, through the Onecta cloud. Only asks: there is no code here that changes anything. */
export function onecta(options: OnectaOptions & { part?: Part; gateway?: string }, tokens: TokenStore): Adapter {
  const ask = session(options, tokens), parse = PARTS[options.part ?? 'tank'];
  // Daikin allows 200 requests a day for all its devices together. This takes 96 at most.
  return { via: 'Daikin Onecta', everyMs: EVERY, read: async () => parse(await ask(), options.gateway) };
}

/** Asks Daikin which air conditioners there are. */
export const findAircos = async (options: OnectaOptions, tokens: TokenStore) => aircosIn(await session(options, tokens)());

function session(options: OnectaOptions, tokens: TokenStore): Ask {
  const known = sessions.get(tokens) ?? new Map<string, Ask>(), key = JSON.stringify([options.base, options.clientId]);
  sessions.set(tokens, known);
  const ask = known.get(key) ?? open(options, tokens);
  known.set(key, ask);
  return ask;
}

/** Everything in the account, in one request. Devices that ask within a minute of each other share the answer, also when it is an error. */
function open(options: OnectaOptions, tokens: TokenStore): Ask {
  let shared: { at: number; answer: Promise<unknown> } | null = null;
  let refused: { refresh: string; at: number } | null = null, blocked = 0;

  async function access(): Promise<string> {
    const saved = tokens.get('onecta');
    if (!saved) throw new Error('nog niet gekoppeld');
    if (saved.expires > Date.now() + 60_000) return saved.access;
    if (refused?.refresh === saved.refresh && Date.now() - refused.at < 3_600_000) throw new Error('koppel de boiler opnieuw');
    const fresh = await login(options, { grant_type: 'refresh_token', refresh_token: saved.refresh });
    if (!fresh) { refused = { refresh: saved.refresh, at: Date.now() }; throw new Error('koppel de boiler opnieuw'); }
    tokens.set('onecta', fresh);
    return fresh.access;
  }

  async function fetchAll(): Promise<unknown> {
    // asking on while blocked makes the block last longer
    if (Date.now() < blocked) throw new Error('daglimiet van Daikin bereikt');
    const res = await fetch(`${options.base}/v1/gateway-devices`, { headers: { authorization: `Bearer ${await access()}`, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (res.status === 429) {
      const seconds = Number(res.headers.get('retry-after'));
      blocked = Date.now() + Math.min(seconds > 0 ? seconds : 3600, 86_400) * 1000;
      throw new Error('daglimiet van Daikin bereikt');
    }
    if (res.status === 401) {
      // withdrawn before its time: the next read asks for a new one
      const saved = tokens.get('onecta');
      if (saved) tokens.set('onecta', { ...saved, expires: 0 });
    }
    if (!res.ok) throw new Error(`Daikin gaf status ${res.status}`);
    return res.json();
  }

  return () => {
    const age = shared ? Date.now() - shared.at : NaN;
    if (!shared || !(age >= 0 && age < 60_000)) shared = { at: Date.now(), answer: fetchAll() };
    return shared.answer;
  };
}
