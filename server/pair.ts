// Links a device once and stores the key in data/tokens.json. Run it yourself, on your own network:
//   npm run pair -- hue 192.168.x.y
import { hostname } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import LGTV from 'lgtv2';
import { z } from 'zod';
import { baseUrl, localJson } from './adapters/http.ts';
import { tokenSchema } from './adapters/homeconnect.ts';
import { DATA_DIR } from './config.ts';
import { fileTokens, type TokenStore } from './tokens.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const NEVER = Number.MAX_SAFE_INTEGER;

/** Asks the bridge for a key. Works only after someone presses the round button on it. */
export async function pairHue(host: string, tries = 30, pause = 2000): Promise<string> {
  for (let i = 0; i < tries; i++) {
    const [answer] = z.array(z.object({ success: z.object({ username: z.string() }).optional(), error: z.object({ type: z.number(), description: z.string() }).optional() }))
      .parse(await localJson(`${baseUrl(host, 'https')}/api`, { method: 'POST', body: { devicetype: `wattf#${hostname().slice(0, 18)}`, generateclientkey: true } }));
    if (answer?.success) return answer.success.username;
    if (answer?.error?.type !== 101) throw new Error(answer?.error?.description ?? 'onbekend antwoord');
    if (i === 0) console.log('Druk nu op de ronde knop van de Hue Bridge.');
    await wait(pause);
  }
  throw new Error('de knop is niet op tijd ingedrukt');
}

/** Home Connect login with a code, so no password ever reaches WattF. */
export async function pairHomeConnect(clientId: string, tokens: TokenStore, base = 'https://api.home-connect.com') {
  const post = async (path: string, form: Record<string, string>) => {
    const res = await fetch(`${base}/security/oauth/${path}`, { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(15_000) });
    return { ok: res.ok, body: (await res.json()) as unknown };
  };
  // only the right to look, not to start programs
  const start = await post('device_authorization', { client_id: clientId, scope: 'IdentifyAppliance Dishwasher-Monitor' });
  if (!start.ok) throw new Error(`Home Connect weigert: ${JSON.stringify(start.body)}`);
  const code = z.object({ device_code: z.string(), user_code: z.string(), verification_uri: z.string(), expires_in: z.number(), interval: z.number().default(5) }).parse(start.body);
  console.log(`Open ${code.verification_uri} en vul deze code in: ${code.user_code}`);
  const until = Date.now() + code.expires_in * 1000;
  let interval = code.interval;
  while (Date.now() < until) {
    await wait(interval * 1000);
    const answer = await post('token', { grant_type: 'device_code', device_code: code.device_code, client_id: clientId });
    if (answer.ok) {
      const t = tokenSchema.parse(answer.body);
      tokens.set('homeconnect', { access: t.access_token, refresh: t.refresh_token, expires: Date.now() + t.expires_in * 1000 });
      return;
    }
    const { error } = z.object({ error: z.string() }).parse(answer.body);
    if (error === 'slow_down') interval += 5;
    else if (error !== 'authorization_pending') throw new Error(`Home Connect weigert: ${error}`);
  }
  throw new Error('de code is verlopen');
}

export function pairTv(target: { host: string; port?: number; secure?: boolean }, tokens: TokenStore): Promise<void> {
  return new Promise((resolve, reject) => {
    const tv = new LGTV({ ...target, clientKey: '', reconnect: false, learnMac: false, timeout: 60_000,
      saveKey: (key, done) => { tokens.set(`webos:${target.host}`, { access: key, refresh: '', expires: NEVER }); done(); } });
    tv.on('prompt', () => console.log('Accepteer het verzoek op de tv.'));
    tv.on('error', (e: Error) => { tv.disconnect(); reject(e); });
    tv.on('connect', () => { tv.disconnect(); resolve(); });
  });
}

/** HomeWizard API v2 and the Hue Sync Box both give a token after a press on their button. */
async function pairWithButton(what: string, request: () => Promise<string>): Promise<string> {
  console.log(`Druk op de knop van de ${what}.`);
  for (let i = 0; i < 30; i++) {
    try { return await request(); } catch { await wait(2000); }
  }
  throw new Error('de knop is niet op tijd ingedrukt');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { positionals: [what, target] } = parseArgs({ allowPositionals: true });
  const tokens = fileTokens(join(DATA_DIR, 'tokens.json')), show = (key: string, value: string) => console.log(`Gelukt. Zet dit in data/config.json bij dit apparaat: "${key}": "${value}"`);
  const need = () => { if (!target) throw new Error(`gebruik: npm run pair -- ${what} <adres>`); return target; };
  try {
    if (what === 'hue') show('key', await pairHue(need()));
    else if (what === 'dishwasher') { await pairHomeConnect(need(), tokens); console.log('Gelukt. De vaatwasser is gekoppeld.'); }
    else if (what === 'tv') { await pairTv({ host: need() }, tokens); console.log('Gelukt. De tv is gekoppeld.'); }
    else if (what === 'homewizard') {
      show('token', await pairWithButton('HomeWizard-meter', async () => z.object({ token: z.string() }).parse(await localJson(`${baseUrl(need(), 'https')}/api/user`, { method: 'POST', headers: { 'x-api-version': '2' }, body: { name: 'local/wattf' } })).token));
    } else if (what === 'syncbox') {
      show('token', await pairWithButton('Hue Sync Box, ongeveer drie seconden', async () => z.object({ accessToken: z.string() }).parse(await localJson(`${baseUrl(need(), 'https')}/api/v1/registrations`, { method: 'POST', body: { appName: 'wattf', instanceName: 'wattf' } })).accessToken));
    } else console.log('Gebruik: npm run pair -- hue|tv|homewizard|syncbox <adres>, of npm run pair -- dishwasher <client-id>');
    process.exitCode = 0;
  } catch (e) {
    console.error(`Niet gelukt: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}
