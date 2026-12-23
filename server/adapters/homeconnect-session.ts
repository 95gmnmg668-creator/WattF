import { z } from 'zod';
import type { TokenStore } from '../tokens.ts';

export const tokenSchema = z.object({ access_token: z.string(), refresh_token: z.string(), expires_in: z.number() });
export interface HomeConnectOptions { clientId: string; clientSecret?: string; appliance: string; base: string }

/** The login at Home Connect. Reading and operating share one, because a renewed login makes the old one useless. */
export interface HomeConnectSession {
  token(): Promise<string>;
  get(path: string): Promise<unknown>;
  /** Id of the first appliance of the chosen type. */
  appliance(): Promise<string>;
}

/** Home Connect answered, but with an error. */
export class HttpError extends Error {
  readonly status: number;
  constructor(status: number) { super(`Home Connect gaf status ${status}`); this.status = status; }
}

const appliances = z.object({ data: z.object({ homeappliances: z.array(z.object({ haId: z.string(), type: z.string(), connected: z.boolean() })) }) });
const sessions = new WeakMap<TokenStore, Map<string, HomeConnectSession>>();

export function homeConnectSession(options: HomeConnectOptions, tokens: TokenStore): HomeConnectSession {
  const known = sessions.get(tokens) ?? new Map<string, HomeConnectSession>(), key = JSON.stringify([options.base, options.clientId, options.appliance]);
  sessions.set(tokens, known);
  const session = known.get(key) ?? open(options, tokens);
  known.set(key, session);
  return session;
}

function open(options: HomeConnectOptions, tokens: TokenStore): HomeConnectSession {
  let haId: string | null = null, refused: { refresh: string; at: number } | null = null, renewing: Promise<string> | null = null;

  async function renew(refresh: string): Promise<string> {
    // Bosch allows 100 refreshes a day, so do not keep asking with a login that was refused
    if (refused?.refresh === refresh && Date.now() - refused.at < 3_600_000) throw new Error('koppel de vaatwasser opnieuw');
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: options.clientId });
    if (options.clientSecret) body.set('client_secret', options.clientSecret);
    const res = await fetch(`${options.base}/security/oauth/token`, { method: 'POST', body, signal: AbortSignal.timeout(15_000) });
    if (res.status === 400 || res.status === 401) { refused = { refresh, at: Date.now() }; throw new Error('koppel de vaatwasser opnieuw'); }
    if (!res.ok) throw new Error(`vernieuwen van de koppeling mislukt, status ${res.status}`);
    const fresh = tokenSchema.parse(await res.json());
    tokens.set('homeconnect', { access: fresh.access_token, refresh: fresh.refresh_token, expires: Date.now() + fresh.expires_in * 1000 });
    return fresh.access_token;
  }

  async function token(): Promise<string> {
    const saved = tokens.get('homeconnect');
    if (!saved) throw new Error('nog niet gekoppeld');
    if (saved.expires > Date.now() + 60_000) return saved.access;
    renewing ??= renew(saved.refresh).finally(() => { renewing = null; });
    return renewing;
  }

  async function get(path: string): Promise<unknown> {
    const res = await fetch(`${options.base}/api/homeappliances${path}`, {
      headers: { authorization: `Bearer ${await token()}`, accept: 'application/vnd.bsh.sdk.v1+json' }, signal: AbortSignal.timeout(15_000)
    });
    if (!res.ok) throw new HttpError(res.status);
    return res.json();
  }

  return {
    token, get,
    async appliance() {
      if (haId) return haId;
      const found = appliances.parse(await get('')).data.homeappliances.find((a) => a.type === options.appliance);
      if (!found) throw new Error('geen apparaat van dit type in Home Connect');
      return (haId = found.haId);
    }
  };
}
