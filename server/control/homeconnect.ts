import { z } from 'zod';
import { homeConnectSession, HttpError, type HomeConnectOptions } from '../adapters/homeconnect-session.ts';
import { last, statusValues } from '../adapters/homeconnect.ts';
import type { TokenStore } from '../tokens.ts';

/** Reading and sending take a moment, and the machine counts down meanwhile. */
const MARGIN = 180;
const START = 'BSH.Common.Option.StartInRelative';
const TYPE = 'application/vnd.bsh.sdk.v1+json';
const selected = z.object({ data: z.object({ key: z.string(), options: z.array(z.object({ key: z.string(), value: z.unknown() })).default([]) }) });
const available = z.object({ data: z.object({ options: z.array(z.object({ key: z.string(), constraints: z.object({ min: z.number(), max: z.number(), stepsize: z.number() }).partial().optional() })).default([]) }) });

/** The program that someone chose on the machine. */
export interface Chosen {
  key: string;
  /** How long it takes, when the machine tells. */
  hours: number | null;
  /** Longest delay in seconds, 0 when it cannot start later. */
  longest: number;
  step: number;
  /** Extra options that someone chose, such as extra dry. */
  extras: string[];
}

/** Bosch refused, so nothing has changed. Any other error leaves it unknown whether the start arrived. */
export class Refused extends Error {}

export interface Dishwasher {
  /** Why it cannot be started now, or null when it can. Always a fresh answer from the machine. */
  obstacle(): Promise<string | null>;
  /** null when nobody chose a program. */
  chosen(): Promise<Chosen | null>;
  start(program: Chosen, delay: number): Promise<void>;
  /** The machine itself says that it runs, or will start after about this many seconds. */
  started(delay: number): Promise<boolean>;
}

/** Operates a Home Connect dishwasher. Kept apart from the adapter, so that reading can never change anything. */
export function homeConnectDishwasher(options: HomeConnectOptions, tokens: TokenStore): Dishwasher {
  const session = homeConnectSession(options, tokens), path = async () => `/${encodeURIComponent(await session.appliance())}`;
  const values = async () => statusValues(await session.get(`${await path()}/status`));
  return {
    async obstacle() {
      const now = await values(), state = now.get('OperationState') ?? '';
      if (state === 'Run' || state === 'Pause') return 'De vaatwasser is al bezig.';
      if (state === 'DelayedStart') return 'De vaatwasser start straks al vanzelf. Toch nu starten kan op de vaatwasser zelf.';
      if (state === 'Inactive' || state === 'Finished') return 'De vaatwasser staat uit. Zet hem aan en kies een programma.';
      // only a clear "closed" is good enough
      const open = !['Closed', 'Locked'].includes(now.get('DoorState') ?? '');
      if (now.get('RemoteControlStartAllowed') !== 'true') return `Druk op de vaatwasser op Start op afstand${open ? ' en doe de deur dicht' : ''}.`;
      if (open) return 'De deur staat nog open. Doe hem dicht.';
      if (now.get('RemoteControlActive') === 'false') return 'Bediening op afstand staat uit in de Home Connect-app.';
      if (now.get('LocalControlActive') === 'true') return 'Iemand bedient de vaatwasser. Probeer het zo nog eens.';
      return state === 'Ready' ? null : 'De vaatwasser vraagt aandacht. Kijk even op de machine.';
    },
    async chosen() {
      const answer = await session.get(`${await path()}/programs/selected`).catch((e: unknown) => {
        if (e instanceof HttpError && e.status === 404) return null;
        throw e;
      });
      if (!answer) return null;
      const { data } = selected.parse(answer);
      const possible = available.parse(await session.get(`${await path()}/programs/available/${encodeURIComponent(data.key)}`)).data.options, limits = possible.find((o) => o.key === START)?.constraints;
      const extras = data.options.filter((o) => o.key.startsWith('Dishcare.') && o.value === true && possible.some((p) => p.key === o.key)).map((o) => o.key);
      const seconds = data.options.find((o) => ['RemainingProgramTime', 'EstimatedTotalProgramTime'].includes(last(o.key)))?.value;
      return { key: data.key, hours: typeof seconds === 'number' && seconds > 0 ? seconds / 3600 : null, longest: limits?.max ?? 0, step: Math.max(1, limits?.stepsize ?? 1), extras };
    },
    async start(program, delay) {
      // Home Connect only accepts the delay together with the start itself. Zero has to be sent too: a real machine kept an older delay without it
      const later = program.longest > 0 ? [{ key: START, value: delay, unit: 'seconds' }] : [];
      const body = JSON.stringify({ data: { key: program.key, options: [...program.extras.map((key) => ({ key, value: true })), ...later] } });
      const url = `${options.base}/api/homeappliances${await path()}/programs/active`, authorization = `Bearer ${await session.token()}`;
      const res = await fetch(url, { method: 'PUT', headers: { authorization, accept: TYPE, 'content-type': TYPE }, body, signal: AbortSignal.timeout(15_000) });
      if (res.status === 403) throw new Refused('WattF heeft geen recht om te starten. Koppel de vaatwasser opnieuw.');
      if (res.status >= 400 && res.status < 500) throw new Refused(`Home Connect weigert de start, status ${res.status}.`);
      if (!res.ok) throw new HttpError(res.status);
    },
    async started(delay) {
      const state = (await values()).get('OperationState');
      if (state === 'Run') return delay <= MARGIN;
      if (state !== 'DelayedStart') return false;
      const left = selected.parse(await session.get(`${await path()}/programs/active`)).data.options.find((o) => o.key === START)?.value;
      return typeof left === 'number' && Math.abs(left - delay) <= MARGIN;
    }
  };
}
