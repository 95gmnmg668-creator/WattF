import { z } from 'zod';
import type { Token, TokenStore } from '../tokens.ts';

export interface OnectaOptions { clientId: string; clientSecret: string; base: string; login: string }

const answer = z.object({ access_token: z.string(), refresh_token: z.string(), expires_in: z.number() });

export async function login(options: OnectaOptions, form: Record<string, string>): Promise<Token | null> {
  const body = new URLSearchParams({ ...form, client_id: options.clientId, client_secret: options.clientSecret });
  const res = await fetch(`${options.login}/token`, { method: 'POST', body, signal: AbortSignal.timeout(15_000) });
  if (res.status === 400 || res.status === 401) return null;
  if (!res.ok) throw new Error(`inloggen bij Daikin mislukt, status ${res.status}`);
  const t = answer.parse(await res.json());
  return { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000 };
}

/** Daikin allows this many requests in any 24 hours, for all devices in the account together. */
const PER_DAY = 200;
/** Below this many left, reading slows down to once an hour, so that someone can still operate a device. */
const RESERVE = 40;

export interface OnectaSession {
  /** Everything in the account, in one request. Devices that ask within a minute of each other share the answer, also when it is an error. */
  ask(): Promise<unknown>;
  /** An answer that is not older than this moment. Also when reading goes slower to save requests. */
  since(at: number): Promise<unknown>;
  token(): Promise<string>;
  /** Has to see every answer from Daikin: it keeps count, and stops asking when Daikin says so. */
  noted(res: Response): void;
  /** How many requests Daikin still allows today, 0 while it blocks them. */
  left(): number;
}

const sessions = new WeakMap<TokenStore, Map<string, OnectaSession>>();

/** One session for everything in the account, because they share the login and the daily limit. */
export function onectaSession(options: OnectaOptions, tokens: TokenStore): OnectaSession {
  const known = sessions.get(tokens) ?? new Map<string, OnectaSession>(), key = JSON.stringify([options.base, options.clientId]);
  sessions.set(tokens, known);
  const session = known.get(key) ?? open(options, tokens);
  known.set(key, session);
  return session;
}

function open(options: OnectaOptions, tokens: TokenStore): OnectaSession {
  let shared: { at: number; answer: Promise<unknown> } | null = null, renewing: Promise<string> | null = null;
  let refused: { refresh: string; at: number } | null = null, blocked = 0;
  /** Own count, for when Daikin does not tell. */
  let made: number[] = [], told: { left: number; at: number } | null = null;

  async function renew(saved: Token): Promise<string> {
    const fresh = await login(options, { grant_type: 'refresh_token', refresh_token: saved.refresh });
    if (!fresh) { refused = { refresh: saved.refresh, at: Date.now() }; throw new Error('koppel de boiler opnieuw'); }
    tokens.set('onecta', fresh);
    return fresh.access;
  }

  async function token(): Promise<string> {
    // the key to renew with works once, so reading and operating must not use it at the same time
    if (renewing) return renewing;
    const saved = tokens.get('onecta');
    if (!saved) throw new Error('nog niet gekoppeld');
    if (saved.expires > Date.now() + 60_000) return saved.access;
    if (refused?.refresh === saved.refresh && Date.now() - refused.at < 3_600_000) throw new Error('koppel de boiler opnieuw');
    renewing = renew(saved).finally(() => { renewing = null; });
    return renewing;
  }

  function left(): number {
    const now = Date.now();
    if (now < blocked) return 0;
    made = made.filter((at) => now - at < 86_400_000);
    return told && now - told.at < 86_400_000 ? told.left : PER_DAY - made.length;
  }

  function noted(res: Response) {
    const now = Date.now(), header = res.headers.get('x-ratelimit-remaining-day');
    made.push(now);
    if (header && Number.isFinite(Number(header))) told = { left: Number(header), at: now };
    if (res.status === 429) {
      const seconds = Number(res.headers.get('retry-after'));
      blocked = now + Math.min(seconds > 0 ? seconds : 3600, 86_400) * 1000;
    }
    if (res.status === 401) {
      // withdrawn before its time: the next request asks for a new one
      const saved = tokens.get('onecta');
      if (saved) tokens.set('onecta', { ...saved, expires: 0 });
    }
  }

  async function fetchAll(): Promise<unknown> {
    // asking on while blocked makes the block last longer
    if (Date.now() < blocked) throw new Error('daglimiet van Daikin bereikt');
    const res = await fetch(`${options.base}/v1/gateway-devices`, { headers: { authorization: `Bearer ${await token()}`, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    noted(res);
    if (res.status === 429) throw new Error('daglimiet van Daikin bereikt');
    if (!res.ok) throw new Error(`Daikin gaf status ${res.status}`);
    return res.json();
  }

  const fresh = () => (shared = { at: Date.now(), answer: fetchAll() }).answer;
  return {
    token, noted, left,
    ask() {
      const age = shared ? Date.now() - shared.at : NaN;
      if (shared && age >= 0 && age < 60_000) return shared.answer;
      if (shared && age >= 0 && age < 3_600_000 && left() > 0 && left() <= RESERVE) return Promise.reject(new Error('Daikin-verzoeken gespaard'));
      return fresh();
    },
    since: (at) => (shared && shared.at >= at && shared.at <= Date.now() ? shared.answer : fresh())
  };
}
