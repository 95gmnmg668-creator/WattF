import { z } from 'zod';
import type { Activity, Report } from '../../shared/types.ts';
import type { TokenStore } from '../tokens.ts';
import type { Adapter } from './types.ts';

const appliances = z.object({ data: z.object({ homeappliances: z.array(z.object({ haId: z.string(), type: z.string(), connected: z.boolean() })) }) });
const status = z.object({ data: z.object({ status: z.array(z.object({ key: z.string(), value: z.unknown() })) }) });
const program = z.object({ data: z.object({ key: z.string(), options: z.array(z.object({ key: z.string(), value: z.unknown() })).default([]) }) });
export const tokenSchema = z.object({ access_token: z.string(), refresh_token: z.string(), expires_in: z.number() });

const ACTIVITY: Record<string, Activity> = {
  Inactive: 'off', Ready: 'on', DelayedStart: 'ready', Run: 'running', Pause: 'running', ActionRequired: 'unknown', Finished: 'finished', Error: 'unknown', Aborting: 'unknown'
};
const PROGRAMS: Record<string, string> = { Eco50: 'Eco', Auto2: 'Auto', Quick45: 'Kort', Quick65: 'Kort', Intensiv70: 'Intensief', NightWash: 'Stil', Glas40: 'Glas', PreRinse: 'Voorspoelen' };
const last = (key: string) => key.split('.').at(-1) ?? key;

/** Bosch dishwasher through Home Connect. This is a cloud service: Bosch supports no official local connection. */
export function homeconnect(options: { clientId: string; clientSecret?: string; appliance: string; base: string }, tokens: TokenStore): Adapter {
  let haId: string | null = null;
  let refused: { refresh: string; at: number } | null = null;

  async function accessToken(): Promise<string> {
    const saved = tokens.get('homeconnect');
    if (!saved) throw new Error('nog niet gekoppeld');
    if (saved.expires > Date.now() + 60_000) return saved.access;
    // Bosch allows 100 refreshes a day, so do not keep asking with a login that was refused
    if (refused?.refresh === saved.refresh && Date.now() - refused.at < 3_600_000) throw new Error('koppel de vaatwasser opnieuw');
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: saved.refresh, client_id: options.clientId });
    if (options.clientSecret) body.set('client_secret', options.clientSecret);
    const res = await fetch(`${options.base}/security/oauth/token`, { method: 'POST', body, signal: AbortSignal.timeout(15_000) });
    if (res.status === 400 || res.status === 401) { refused = { refresh: saved.refresh, at: Date.now() }; throw new Error('koppel de vaatwasser opnieuw'); }
    if (!res.ok) throw new Error(`vernieuwen van de koppeling mislukt, status ${res.status}`);
    const fresh = tokenSchema.parse(await res.json());
    tokens.set('homeconnect', { access: fresh.access_token, refresh: fresh.refresh_token, expires: Date.now() + fresh.expires_in * 1000 });
    return fresh.access_token;
  }

  async function get(path: string): Promise<unknown> {
    const res = await fetch(`${options.base}/api/homeappliances${path}`, {
      headers: { authorization: `Bearer ${await accessToken()}`, accept: 'application/vnd.bsh.sdk.v1+json' }, signal: AbortSignal.timeout(15_000)
    });
    if (!res.ok) throw new Error(`Home Connect gaf status ${res.status}`);
    return res.json();
  }

  return {
    // Home Connect allows 1000 requests a day. Two requests every 4 minutes stay under that.
    via: 'Home Connect', everyMs: 240_000,
    async read(): Promise<Report> {
      if (!haId) {
        const found = appliances.parse(await get('')).data.homeappliances.find((a) => a.type === options.appliance);
        if (!found) throw new Error('geen apparaat van dit type in Home Connect');
        haId = found.haId;
      }
      const values = new Map(status.parse(await get(`/${encodeURIComponent(haId)}/status`)).data.status.map((s) => [last(s.key), last(String(s.value))]));
      const state = values.get('OperationState'), door = values.get('DoorState');
      const report: Report = { activity: (state && ACTIVITY[state]) || 'unknown' };
      if (door) report.door = door === 'Open' ? 'open' : 'closed';
      if (state === 'Run' || state === 'DelayedStart' || state === 'Pause') {
        const { data } = program.parse(await get(`/${encodeURIComponent(haId)}/programs/active`));
        report.program = PROGRAMS[last(data.key)] ?? last(data.key);
        const left = data.options.find((o) => last(o.key) === 'RemainingProgramTime')?.value;
        if (typeof left === 'number') report.minutesLeft = Math.round(left / 60);
      }
      return report;
    }
  };
}
