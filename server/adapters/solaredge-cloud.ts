import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { Body, Equator, Horizon, Observer } from 'astronomy-engine';
import { z } from 'zod';
import { HOUR, startOfDay } from '../../shared/time.ts';
import type { Report } from '../../shared/types.ts';
import type { Token, TokenStore } from '../tokens.ts';
import type { Adapter } from './types.ts';

/** `connect`: where someone gives permission. `base`: where the readings come from. */
export interface SolaredgeOptions { clientId: string; clientSecret: string; base: string; connect: string }

/** The browser comes back here after the login, on the computer that runs the command. Has to be the same as at SolarEdge, to the letter. */
export const REDIRECT = 'http://localhost:8765/callback';
/** What the panels gave, and nothing about the separate devices. */
const SCOPE = 'SITE_DATA';
const MINUTE = 60_000, QUARTER = HOUR / 4;

const answer = z.object({ access_token: z.string(), refresh_token: z.string(), expires_in: z.number() });

/** Where SolarEdge turned out to want a form instead of JSON. */
const formOnly = new Set<string>();

/** The words of SolarEdge itself, short and without anything that was sent. */
function reason(text: string, sent: string[]): string {
  let said = text;
  try {
    const { error, error_description, message, detail } = JSON.parse(text) as Record<string, unknown>;
    said = [error, error_description, message, detail].filter((v) => typeof v === 'string').join(', ');
  } catch { /* plain text */ }
  for (const value of sent) said = said.replaceAll(value, '…');
  return said.startsWith('<') ? '' : said.replace(/[^\p{L}\p{N}\p{P} ]+/gu, ' ').trim().slice(0, 160);
}

/**
 * Asks for a token. The explanation of SolarEdge could not be opened, and working projects differ: some send JSON, others a form
 * with the secret in the header. So a refusal of the one is followed by the other. `refused` says what SolarEdge answered.
 */
async function login(options: SolaredgeOptions, form: Record<string, string>): Promise<Token | { refused: string }> {
  const { clientId, clientSecret, base } = options, refusals: string[] = [];
  const json = { name: 'json', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...form, client_id: clientId, client_secret: clientSecret }) };
  const basic = { name: 'formulier', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}` }, body: new URLSearchParams(form).toString() };
  for (const { name, headers, body } of formOnly.has(base) ? [basic] : [json, basic]) {
    const res = await fetch(`${base}/oauth2/token`, { method: 'POST', headers: { ...headers, accept: 'application/json' }, body, signal: AbortSignal.timeout(15_000) });
    if (res.status === 400 || res.status === 401) {
      const said = reason(await res.text(), [clientSecret, clientId, form.code, form.refresh_token].filter((v) => !!v) as string[]);
      refusals.push(`${name} ${res.status}${said && `, ${said}`}`);
      continue;
    }
    if (!res.ok) throw new Error(`inloggen bij SolarEdge mislukt, ${[...refusals, `${name} ${res.status}`].join('; ')}`);
    if (name === basic.name) formOnly.add(base);
    const t = answer.parse(await res.json());
    return { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000 };
  }
  return { refused: refusals.join('; ') };
}

/** Reads the address where the browser ended up. SolarEdge leaves out `state`, so only a wrong one tells something. */
function landed(address: string, state: string): { code: string; site: string } {
  const values = URL.canParse(address) ? new URL(address).searchParams : new URLSearchParams();
  if (values.get('error')) throw new Error('SolarEdge gaf geen toestemming');
  const code = values.get('code'), site = values.get('site_id');
  if (!code || !site || !/^\d+$/.test(site)) throw new Error(`in dit adres staat geen code. Kopieer het hele adres, het begint met ${REDIRECT}`);
  if ((values.get('state') ?? state) !== state) throw new Error('dit adres hoort bij een eerdere poging');
  return { code, site };
}

/** Waits for the browser to come back. Never answers when something else already uses the port: then pasting still works. */
function callback(signal: AbortSignal): Promise<string> {
  return new Promise((resolve) => {
    const { port, pathname, origin } = new URL(REDIRECT);
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', origin), back = url.pathname === pathname && (url.searchParams.has('code') || url.searchParams.has('error'));
      res.writeHead(back ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' }).end(back ? 'Je kunt dit venster sluiten. Kijk in Terminal of het gelukt is.' : '');
      if (back) resolve(url.href);
    });
    server.on('error', () => {});
    server.listen(Number(port), '127.0.0.1');
    signal.addEventListener('abort', () => { server.close(); server.closeAllConnections(); });
  });
}

/** Login in the browser at SolarEdge itself, so no password ever reaches WattF. Gives the number of the installation. */
export async function pairSolaredge(options: SolaredgeOptions, tokens: TokenStore, ask: (question: string, signal: AbortSignal) => Promise<string>): Promise<string> {
  const state = randomUUID(), done = new AbortController(), returned = callback(done.signal);
  const values = { client_id: options.clientId, scope: SCOPE, redirect_uri: REDIRECT, state, access_duration: '24' };
  console.log(`Open deze link, log in met je mySolarEdge-account en geef toestemming:\n${options.connect}/authorize?${new URLSearchParams(values).toString()}`);
  let address: string;
  try {
    const pasted = ask('Daarna gaat WattF vanzelf verder. Zie je een pagina die niet opent, plak dan hier het hele adres uit de adresbalk: ', done.signal);
    // the question is dropped once the browser is back
    pasted.catch(() => {});
    address = (await Promise.race([returned, pasted])).trim();
  } finally {
    done.abort();
  }
  const { code, site } = landed(address, state);
  const token = await login(options, { grant_type: 'authorization_code', code, redirect_uri: REDIRECT });
  if ('refused' in token) throw new Error(`SolarEdge weigert de code. Hij is maar kort geldig. Klopt het Client Secret? Antwoord van SolarEdge: ${token.refused}`);
  tokens.set('solaredge', token);
  return site;
}

/** Height of the sun above the horizon in degrees. The middle of the country is close enough to know whether panels can give anything. */
const HERE = new Observer(52.1, 5.2, 0);
export function sunHeight(ms: number): number {
  const at = new Date(ms), { ra, dec } = Equator(Body.Sun, at, HERE, true, true);
  return Horizon(at, HERE, ra, dec, 'normal').altitude;
}
/** With the sun this low an inverter may sleep, and what is missed is next to nothing. Silence higher up means that something is unknown. */
const LOW = 6;

/** SolarEdge allows 2,000 requests a month, so about 64 a day. This many leaves room for a restart now and then. */
const PER_DAY = 60;
/** The most that SolarEdge gives in quarters in one request. */
const SPAN = 12 * HOUR;
/** A quarter that has only just ended may still be missing a part. */
const SETTLE = 5 * MINUTE;
/** Without anything new for this long by day, what the panels give is unknown. */
const SILENT = 2 * HOUR;

/** Time between two requests: never more often than there is something new, and in summer so that the month's requests last. */
export function interval(now: number): number {
  const midnight = startOfDay(now);
  const light = Array.from({ length: 96 }, (_, i) => midnight + i * QUARTER).filter((t) => sunHeight(t) > 0).length * QUARTER;
  return Math.max(QUARTER, light / PER_DAY);
}

const FACTOR: Record<string, number> = { W: 1, KW: 1000, MW: 1_000_000 };
const series = z.object({ unit: z.string().transform((u) => u.toUpperCase()).refine((u) => u in FACTOR), values: z.array(z.object({ timestamp: z.iso.datetime({ offset: true }), value: z.number().nullish() })) });

/** Average watts per quarter of an hour, by the start of the quarter. null when SolarEdge has heard nothing. */
export function parsePower(data: unknown): Map<number, number | null> {
  const { unit, values } = series.parse(data);
  return new Map(values.map((v) => [Date.parse(v.timestamp), v.value == null ? null : Math.max(0, v.value * FACTOR[unit]!)]));
}

/**
 * Solar production through the Monitoring API of SolarEdge, for a homeowner. Always behind: SolarEdge gives the average of
 * each quarter of an hour once it is over. So this says what the panels gave, never what they give now.
 */
export function solaredgeCloud(options: SolaredgeOptions & { site: string }, tokens: TokenStore): Adapter {
  let watts = new Map<number, number | null>(), asked: number | null = null, next = 0, failure: unknown = null, refused = '';

  async function token(): Promise<string> {
    const saved = tokens.get('solaredge');
    if (!saved) throw new Error('nog niet gekoppeld');
    if (saved.expires > Date.now() + MINUTE) return saved.access;
    if (refused === saved.refresh) throw new Error('koppel de zonnepanelen opnieuw');
    const fresh = await login(options, { grant_type: 'refresh_token', refresh_token: saved.refresh });
    if ('refused' in fresh) { refused = saved.refresh; throw new Error('koppel de zonnepanelen opnieuw'); }
    // the old one no longer works from here on
    tokens.set('solaredge', fresh);
    return fresh.access;
  }

  async function power(from: number, to: number) {
    const query = new URLSearchParams({ from: new Date(from).toISOString().replace('.000', ''), to: new Date(to).toISOString().replace(/\.\d+/, ''), resolution: 'QUARTER_HOUR', unit: 'W' });
    const res = await fetch(`${options.base}/sites/${options.site}/power?${query}`, { headers: { authorization: `Bearer ${await token()}`, accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 401) {
      // withdrawn before its time: the next request asks for a new one
      const saved = tokens.get('solaredge');
      if (saved) tokens.set('solaredge', { ...saved, expires: 0 });
    }
    if (res.status === 429) {
      // with room left in this minute it can only be the month that is used up
      const month = Number(res.headers.get('x-ratelimit-remaining-minute') ?? 0) > 0;
      next = Date.now() + (month ? HOUR : QUARTER);
      throw new Error(month ? 'maandlimiet van SolarEdge bereikt' : 'SolarEdge vraagt om even te wachten');
    }
    if (!res.ok) throw new Error(`SolarEdge gaf status ${res.status}`);
    // this request counts, also when the answer turns out to be useless
    next = Date.now() + interval(Date.now()) - MINUTE;
    for (const [start, value] of parsePower(await res.json())) watts.set(start, value);
  }

  async function ask(now: number) {
    // what came late is filled in too, because the last half day is always asked again
    const yesterday = startOfDay(now, -1), recent = Math.floor((now - SPAN) / QUARTER) * QUARTER + QUARTER;
    const from = asked == null || now - asked > SPAN ? yesterday : recent;
    next = now + 5 * MINUTE - 1000;
    for (let start = from; start < now; start += SPAN) await power(start, Math.min(now, start + SPAN));
    watts = new Map([...watts].filter(([start]) => start >= yesterday));
    asked = now;
  }

  /** After dark there is nothing new, except right after sunset or when the computer slept through a part of the day. */
  const worth = (now: number) => asked == null || now - asked > SPAN || [now, now - HOUR, asked].some((t) => sunHeight(t) > 0);

  function report(now: number): Report {
    const over = [...watts].filter(([start]) => start + QUARTER + SETTLE <= now).sort(([a], [b]) => a - b), midnight = startOfDay(now);
    const quarters = over.flatMap(([start, value]) => (value != null ? [{ start, kwh: value / 4000 }] : sunHeight(start) < LOW && sunHeight(start + QUARTER) < LOW ? [{ start, kwh: 0 }] : []));
    const today = over.filter(([start, value]) => start >= midnight && value != null), last = today.at(-1);
    const out: Report = { quarters, ...(last && { today: today.reduce((sum, [, value]) => sum + value! / 4000, 0) }) };
    if (sunHeight(now) <= 0) return { ...out, activity: 'standby', power: { value: 0, quality: 'estimated' } };
    if (!last) return { ...out, activity: 'unknown' };
    const upTo = last[0] + QUARTER;
    return now - upTo > SILENT ? { ...out, activity: 'unknown', upTo } : { ...out, activity: last[1]! > 0 ? 'running' : 'standby', upTo, power: { value: last[1]!, quality: 'measured' } };
  }

  return {
    // looks often whether it is time for a request, because the hours of the sun decide that
    via: 'SolarEdge, via internet', everyMs: 5 * MINUTE,
    async read() {
      const now = Date.now();
      if (now >= next && (failure || worth(now))) {
        failure = null;
        try { await ask(now); } catch (e) { failure = e; }
      }
      if (failure) throw failure;
      return report(now);
    }
  };
}
