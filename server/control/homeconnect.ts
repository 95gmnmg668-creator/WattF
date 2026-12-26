import { z } from 'zod';
import { homeConnectSession, HttpError, type HomeConnectOptions } from '../adapters/homeconnect-session.ts';
import { last, statusValues } from '../adapters/homeconnect.ts';
import type { TokenStore } from '../tokens.ts';

/** Reading and sending take a moment, and the machine counts down meanwhile. */
const MARGIN = 180;
/** Only these say that nothing is going on. An error, an empty or a new state says nothing. */
const IDLE = ['Ready', 'Inactive', 'Finished'];
const START = 'BSH.Common.Option.StartInRelative';
const TYPE = 'application/vnd.bsh.sdk.v1+json';
const selected = z.object({ data: z.object({ key: z.string(), options: z.array(z.object({ key: z.string(), value: z.unknown() })).default([]) }) });
const available = z.object({ data: z.object({ options: z.array(z.object({ key: z.string(), constraints: z.object({ min: z.number(), max: z.number(), stepsize: z.number(), available: z.boolean() }).partial().optional() })).default([]) }) });
const programs = z.object({ data: z.object({ programs: z.array(z.object({ key: z.string(), constraints: z.object({ available: z.boolean(), execution: z.string() }).partial().optional() })).default([]) }) });
/** What a program can do hardly changes, and Bosch counts every question. */
const REMEMBER = 3_600_000;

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
  /** Every extra that is on, also one that this program cannot take from a distance. */
  set?: string[];
}

/** A program that the machine offers, with the extra options that it takes. */
export interface Offer { key: string; longest: number; step: number; possible: string[] }

/** null only when the machine clearly says that nothing is going on. */
export type Going = 'washing' | 'waiting' | 'stopping' | 'unknown' | null;

/** Bosch refused, so nothing has changed. Any other error leaves it unknown whether the start arrived. */
export class Refused extends Error {}

export interface Dishwasher {
  /** Why it cannot be started now, or null when it can. Always a fresh answer from the machine. */
  obstacle(): Promise<string | null>;
  /** null when nobody chose a program. */
  chosen(): Promise<Chosen | null>;
  /** The program and extras on the machine, with a single question. null when nobody chose one. */
  selected(): Promise<Pick<Chosen, 'key' | 'hours' | 'extras'> | null>;
  /** Every program that can be started from a distance. */
  offers(): Promise<Offer[]>;
  start(program: Chosen, delay: number): Promise<void>;
  /** What there is to stop: a program that runs, a start that still waits, nothing, or unknown. Always a fresh answer, with the reason when it cannot be stopped from here. */
  going(): Promise<{ what: Going; obstacle: string | null }>;
  /** Seconds until a start that waits. null when none waits, or when the machine does not tell. */
  left(): Promise<number | null>;
  /** Ends the program, or takes back a start that still waits. The machine pumps the water out by itself. */
  stop(): Promise<void>;
  /** The machine itself says that it runs, or will start after about this many seconds. */
  started(delay: number): Promise<boolean>;
}

/** Operates a Home Connect dishwasher. Kept apart from the adapter, so that reading can never change anything. */
export function homeConnectDishwasher(options: HomeConnectOptions, tokens: TokenStore): Dishwasher {
  const session = homeConnectSession(options, tokens), path = async () => `/${encodeURIComponent(await session.appliance())}`;
  const values = async () => statusValues(await session.get(`${await path()}/status`));
  const known = new Map<string, { at: number; offer: Offer }>();
  const offer = async (key: string): Promise<Offer> => {
    const all = available.parse(await session.get(`${await path()}/programs/available/${encodeURIComponent(key)}`)).data.options.filter((o) => o.constraints?.available !== false);
    const limits = all.find((o) => o.key === START)?.constraints;
    return { key, longest: limits?.max ?? 0, step: Math.max(1, limits?.stepsize ?? 1), possible: all.map((o) => o.key).filter((k) => k.startsWith('Dishcare.')) };
  };
  const onMachine = async () => {
    const answer = await session.get(`${await path()}/programs/selected`).catch((e: unknown) => {
      if (e instanceof HttpError && e.status === 404) return null;
      throw e;
    });
    if (!answer) return null;
    const { key, options } = selected.parse(answer).data, seconds = options.find((o) => ['RemainingProgramTime', 'EstimatedTotalProgramTime'].includes(last(o.key)))?.value;
    return { key, hours: typeof seconds === 'number' && seconds > 0 ? seconds / 3600 : null, extras: options.filter((o) => o.key.startsWith('Dishcare.') && o.value === true).map((o) => o.key) };
  };
  const busy = (now: Map<string, string>) => (now.get('RemoteControlActive') === 'false' ? 'Bediening op afstand staat uit in de Home Connect-app.' : now.get('LocalControlActive') === 'true' ? 'Iemand bedient de vaatwasser. Probeer het zo nog eens.' : null);
  const send = async (method: 'PUT' | 'DELETE', body?: string) => fetch(`${options.base}/api/homeappliances${await path()}/programs/active`, {
    method, headers: { authorization: `Bearer ${await session.token()}`, accept: TYPE, ...(body && { 'content-type': TYPE }) }, body, signal: AbortSignal.timeout(15_000)
  });
  return {
    async obstacle() {
      const now = await values(), state = now.get('OperationState') ?? '';
      if (state === 'Run' || state === 'Pause') return 'De vaatwasser is al bezig.';
      if (state === 'DelayedStart') return 'De vaatwasser start straks al vanzelf. Toch nu starten kan op de vaatwasser zelf.';
      if (state === 'Inactive' || state === 'Finished') return 'De vaatwasser staat uit. Zet hem aan.';
      // only a clear "closed" is good enough
      const open = !['Closed', 'Locked'].includes(now.get('DoorState') ?? '');
      if (now.get('RemoteControlStartAllowed') !== 'true') return `Druk op de vaatwasser op Start op afstand${open ? ' en doe de deur dicht' : ''}.`;
      if (open) return 'De deur staat nog open. Doe hem dicht.';
      return busy(now) ?? (state === 'Ready' ? null : 'De vaatwasser vraagt aandacht. Kijk even op de machine.');
    },
    async chosen() {
      const now = await onMachine();
      if (!now) return null;
      const { longest, step, possible } = await offer(now.key);
      return { ...now, longest, step, extras: now.extras.filter((e) => possible.includes(e)), set: now.extras };
    },
    selected: onMachine,
    async offers() {
      const { data } = programs.parse(await session.get(`${await path()}/programs/available`)), found: Offer[] = [];
      for (const { key, constraints } of data.programs) {
        // cleaning the machine itself is not for dishes
        if (last(key) === 'MachineCare' || constraints?.available === false || ['none', 'selectonly'].includes(constraints?.execution ?? '')) continue;
        const before = known.get(key);
        if (before && Date.now() - before.at < REMEMBER) { found.push(before.offer); continue; }
        try {
          const fresh = await offer(key);
          known.set(key, { at: Date.now(), offer: fresh });
          found.push(fresh);
        } catch (e) {
          // one program that cannot be used now does not take away the others
          if (!(e instanceof HttpError) || (e.status !== 404 && e.status !== 409)) throw e;
        }
      }
      return found;
    },
    async start(program, delay) {
      // Home Connect only accepts the delay together with the start itself. Zero has to be sent too: a real machine kept an older delay without it
      const later = program.longest > 0 ? [{ key: START, value: delay, unit: 'seconds' }] : [];
      const res = await send('PUT', JSON.stringify({ data: { key: program.key, options: [...program.extras.map((key) => ({ key, value: true })), ...later] } }));
      if (res.status === 403) throw new Refused('WattF heeft geen recht om te starten. Koppel de vaatwasser opnieuw.');
      if (res.status === 409) throw new Refused('De vaatwasser neemt dit programma nu niet aan. Kies een ander programma of start hem op de machine.');
      if (res.status >= 400 && res.status < 500) throw new Refused(`Home Connect weigert de start, status ${res.status}.`);
      if (!res.ok) throw new HttpError(res.status);
    },
    async going() {
      const now = await values(), state = now.get('OperationState');
      return { what: state === 'Run' || state === 'Pause' ? 'washing' : state === 'DelayedStart' ? 'waiting' : state === 'Aborting' ? 'stopping' : IDLE.includes(state ?? '') ? null : 'unknown', obstacle: busy(now) };
    },
    async left() {
      const answer = await session.get(`${await path()}/programs/active`).catch((e: unknown) => {
        if (e instanceof HttpError && e.status === 404) return null;
        throw e;
      });
      const left = answer && selected.parse(answer).data.options.find((o) => o.key === START)?.value;
      return typeof left === 'number' ? left : null;
    },
    async stop() {
      const res = await send('DELETE');
      if (res.status === 403) throw new Refused('WattF heeft geen recht om te stoppen. Koppel de vaatwasser opnieuw.');
      if (res.status >= 400 && res.status < 500) throw new Refused('De vaatwasser laat zich nu niet stoppen. Doe het op de machine zelf.');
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
