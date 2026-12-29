// Connects one device: asks for what is needed, reads it once, and only then saves it in data/.
//   npm run connect
//   npm run connect -- lampen 192.168.x.y
import { hostname } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import LGTV from 'lgtv2';
import { z } from 'zod';
import type { Report } from '../shared/types.ts';
import { baseUrl, localJson } from './adapters/http.ts';
import { tokenSchema } from './adapters/homeconnect-session.ts';
import { createAdapter } from './adapters/index.ts';
import { DATA_DIR, parseConfig, type DeviceConfig, type Link } from './config.ts';
import { problemIn } from './problem.ts';
import { fileTokens, readJson, writeSafely, type TokenStore } from './tokens.ts';
import { mayTurnOff } from './tvs.ts';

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

/** Home Connect login with a code, so no password ever reaches WattF. Without `control` it only asks the right to look, not to start programs. */
export async function pairHomeConnect(clientId: string, tokens: TokenStore, base = 'https://api.home-connect.com', control = false) {
  const post = async (path: string, form: Record<string, string>) => {
    const res = await fetch(`${base}/security/oauth/${path}`, { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(15_000) });
    return { ok: res.ok, body: (await res.json()) as unknown };
  };
  const start = await post('device_authorization', { client_id: clientId, scope: `IdentifyAppliance Dishwasher-Monitor${control ? ' Dishwasher-Control' : ''}` });
  if (!start.ok) throw new Error(`Home Connect weigert: ${JSON.stringify(start.body)}`);
  const code = z.object({ device_code: z.string(), user_code: z.string(), verification_uri: z.string(), expires_in: z.number(), interval: z.number().default(5) }).parse(start.body);
  console.log(`Open ${code.verification_uri} en vul deze code in: ${code.user_code}. Dat mag ook op je telefoon, binnen ${Math.round(code.expires_in / 60)} minuten.`);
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

export function pairTv(target: { host: string; port?: number; secure?: boolean }, tokens: TokenStore, patience = 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const tv = new LGTV({ host: target.host, port: target.port, secure: target.secure, clientKey: '', reconnect: false, learnMac: false, timeout: 60_000,
      saveKey: (key, done) => { tokens.set(`webos:${target.host}`, { access: key, refresh: '', expires: NEVER }); done(); } });
    const stop = (act: () => void) => { clearTimeout(limit); void tv.disconnect(); act(); };
    const limit = setTimeout(() => stop(() => reject(new Error('er is niet op tijd toestemming gegeven op de tv'))), patience);
    tv.on('prompt', () => console.log('Accepteer het verzoek op de tv. Je hebt daar een minuut voor.'));
    tv.on('error', (e: Error) => stop(() => reject(/\b40[13]\b/.test(e.message) ? new Error('de tv heeft geen toestemming gegeven') : e)));
    tv.on('close', () => stop(() => reject(new Error('verbinding verbroken'))));
    tv.on('connect', () => stop(resolve));
  });
}

/** HomeWizard API v2 and the Hue Sync Box both give a token after a press on their button. */
async function withButton(what: string, request: () => Promise<string>, tries = 30, pause = 2000): Promise<string> {
  console.log(`Druk op de knop van de ${what}.`);
  for (let i = 0; i < tries; i++) {
    try {
      return await request();
    } catch (e) {
      if (problemIn(e) === null) throw e;
      await wait(pause);
    }
  }
  throw new Error('de knop is niet op tijd ingedrukt');
}

/** `hidden`: does not show what someone types or pastes, so a secret never ends up in a screenshot. */
type Ask = (question: string, hidden?: boolean) => Promise<string>;
type Kind = DeviceConfig['kind'];
interface Choice { kind: Kind; name: string; how: 'homewizard' | 'solaredge' | 'hue' | 'homeconnect' | 'daikin' | 'webos' | 'playstation' | 'huesync' | 'homeassistant'; /** Kind of entity in Home Assistant. */ entity?: string }

export const CHOICES: Record<string, Choice> = {
  meter: { kind: 'grid', name: 'Slimme meter', how: 'homewizard' },
  zonnepanelen: { kind: 'solar', name: 'Zonnepanelen', how: 'solaredge' },
  lampen: { kind: 'lights', name: 'Verlichting', how: 'hue' },
  vaatwasser: { kind: 'dishwasher', name: 'Vaatwasser', how: 'homeconnect' },
  wasmachine: { kind: 'washer', name: 'Wasmachine', how: 'homewizard' },
  droger: { kind: 'dryer', name: 'Droger', how: 'homewizard' },
  warmtepomp: { kind: 'heatpump', name: 'Warmtepomp', how: 'homeassistant', entity: 'climate' },
  boiler: { kind: 'boiler', name: 'Boiler', how: 'homeassistant', entity: 'water_heater' },
  airco: { kind: 'airco', name: 'Airco', how: 'daikin' },
  'airco-cloud': { kind: 'airco', name: 'Airco via Home Assistant', how: 'homeassistant', entity: 'climate' },
  tv: { kind: 'tv', name: 'Tv', how: 'webos' },
  'oude-tv': { kind: 'oldtv', name: 'Oude tv', how: 'homewizard' },
  'apple-tv': { kind: 'mediaplayer', name: 'Apple TV', how: 'homeassistant', entity: 'media_player' },
  syncbox: { kind: 'syncbox', name: 'Hue Sync Box', how: 'huesync' },
  playstation: { kind: 'console', name: 'PlayStation 5', how: 'playstation' },
  computer: { kind: 'computer', name: 'Computer', how: 'homewizard' },
  airfryer: { kind: 'airfryer', name: 'Airfryer', how: 'homewizard' }
};

async function linkFor(choice: Choice, ask: Ask, tokens: TokenStore): Promise<Link> {
  const address = async (what: string) => (await ask(`Adres van ${what}, bijvoorbeeld 192.168.x.y: `)).trim();
  switch (choice.how) {
    case 'homewizard': {
      const host = await address(choice.kind === 'grid' ? 'de HomeWizard-meter' : 'de HomeWizard-meetstekker');
      try {
        await localJson(`${baseUrl(host, 'http')}/api/v1/data`);
        return { type: 'homewizard', host };
      } catch (e) {
        if (problemIn(e) === null) throw e;
      }
      console.log('De lokale API staat uit. Zet hem aan in de HomeWizard-app en begin opnieuw, of gebruik de knop.');
      const token = await withButton('HomeWizard', async () => z.object({ token: z.string() }).parse(await localJson(`${baseUrl(host, 'https')}/api/user`, { method: 'POST', headers: { 'x-api-version': '2' }, body: { name: 'local/wattf' } })).token);
      return { type: 'homewizard', host, token };
    }
    case 'solaredge': {
      const link = { type: 'solaredge' as const, host: await address('de omvormer'), unit: 1 };
      // inverters with a display use 502 unless someone changed it
      try {
        await createAdapter({ ...link, port: 1502 }, tokens).read();
        return { ...link, port: 1502 };
      } catch (e) {
        return await createAdapter({ ...link, port: 502 }, tokens).read().then(() => ({ ...link, port: 502 }), () => { throw e; });
      }
    }
    case 'hue': {
      const host = await address('de Hue Bridge'), key = await pairHue(host);
      const control = /^ja$/i.test((await ask('Mag je lampen aan en uit zetten vanaf het scherm van WattF? Typ ja, of druk op Enter voor alleen meekijken: ')).trim());
      return { type: 'hue', host, key, control };
    }
    case 'daikin': return { type: 'daikin', host: await address('de airco') };
    case 'playstation': return { type: 'playstation', host: await address('de PlayStation'), port: 9302 };
    case 'webos': { const host = await address('de tv, die aan moet staan'); await pairTv({ host }, tokens); return { type: 'webos', host, control: await mayTurnOff(ask) }; }
    case 'huesync': {
      const host = await address('de Sync Box');
      const token = await withButton('Hue Sync Box en houd hem ongeveer drie seconden vast', async () => z.object({ accessToken: z.string() }).parse(await localJson(`${baseUrl(host, 'https')}/api/v1/registrations`, { method: 'POST', body: { appName: 'wattf', instanceName: 'wattf' } })).accessToken);
      return { type: 'huesync', host, token };
    }
    case 'homeconnect': {
      const clientId = (await ask('Client-id van developer.home-connect.com: ')).trim();
      const control = /^ja$/i.test((await ask('Mag WattF de vaatwasser zelf starten op het goedkoopste moment, zodra jij op Start op afstand drukt? Typ ja, of druk op Enter voor alleen meekijken: ')).trim());
      await pairHomeConnect(clientId, tokens, undefined, control);
      return { type: 'homeconnect', clientId, appliance: 'Dishwasher', base: 'https://api.home-connect.com', control, button: false };
    }
    case 'homeassistant': {
      const url = (await ask('Adres van Home Assistant, bijvoorbeeld http://homeassistant.local:8123: ')).trim().replace(/\/$/, ''), token = (await ask('Toegangstoken uit je profiel in Home Assistant, je ziet niet wat je plakt: ', true)).trim();
      const all = z.array(z.object({ entity_id: z.string(), attributes: z.object({ friendly_name: z.string().optional(), device_class: z.string().optional() }) }))
        .parse(await localJson(`${url}/api/states`, { headers: { authorization: `Bearer ${token}` } }));
      const pick = async (question: string, found: typeof all) => {
        found.forEach((e, i) => console.log(`${i + 1}. ${e.attributes.friendly_name ?? e.entity_id} (${e.entity_id})`));
        return found[Number(await ask(question)) - 1]?.entity_id;
      };
      const state = await pick('Welke is het? Nummer: ', all.filter((e) => e.entity_id.startsWith(`${choice.entity}.`)));
      if (!state) throw new Error('niet gevonden in Home Assistant');
      const meters = choice.entity === 'media_player' ? [] : all.filter((e) => e.attributes.device_class === 'power');
      const power = meters.length ? await pick('Welke meet het vermogen? Nummer, of leeg: ', meters) : undefined;
      return { type: 'homeassistant', url, token, entities: { state, ...(power ? { power } : {}) } };
    }
  }
}

const target = (link?: Link) => (!link ? '' : link.type === 'homeassistant' ? link.entities.state : link.type === 'homeconnect' || link.type === 'solaredge-cloud' ? link.type : link.type === 'onecta' ? link.gateway ?? link.part : link.host);

/** Adds a device to data/config.json, or replaces the same device when it was already there. */
export function saveDevice(dir: string, device: Pick<DeviceConfig, 'kind' | 'name'> & { link: Link }, solarKwp?: number): string {
  const path = join(dir, 'config.json'), raw = (readJson(path) ?? { devices: [] }) as { solarKwp?: number; devices: DeviceConfig[] };
  if (solarKwp) raw.solarKwp = solarKwp;
  const single = ['grid', 'solar', 'dishwasher'].includes(device.kind);
  const same = raw.devices.find((d) => d.kind === device.kind && (single || !d.link || target(d.link) === target(device.link)));
  if (same) same.link = device.link;
  else {
    const names = new Set(raw.devices.map((d) => d.id));
    let n = 1;
    while (names.has(n === 1 ? device.kind : `${device.kind}-${n}`)) n++;
    raw.devices.push({ id: n === 1 ? device.kind : `${device.kind}-${n}`, kind: device.kind, name: n === 1 ? device.name : `${device.name} ${n}`, link: device.link });
  }
  parseConfig(raw);
  writeSafely(path, `${JSON.stringify(raw, null, 2)}\n`);
  return same?.name ?? raw.devices.at(-1)!.name;
}

/** Links one device, reads it once and saves it. Nothing is saved when reading fails. */
export async function connectDevice(what: string, ask: Ask, dir: string, tokens: TokenStore = fileTokens(join(dir, 'tokens.json'))): Promise<{ name: string; report: Report }> {
  const choice = CHOICES[what];
  if (!choice) throw new Error(`kies uit ${Object.keys(CHOICES).join(', ')}`);
  const link = await linkFor(choice, ask, tokens), adapter = createAdapter(link, tokens);
  const report = await adapter.read().finally(() => adapter.close?.());
  const kwp = choice.kind === 'solar' ? Number((await ask('Vermogen van je panelen in kWp, of leeg: ')).replace(',', '.')) : 0;
  return { name: saveDevice(dir, { kind: choice.kind, name: choice.name.replace(' via Home Assistant', ''), link }, kwp > 0 ? kwp : undefined), report };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [given, address] = process.argv.slice(2), names = Object.keys(CHOICES);
  let quiet = false;
  const screen = new Writable({ write: (chunk: Buffer, _encoding, done) => { if (!quiet) process.stdout.write(chunk); done(); } });
  const terminal = createInterface({ input: process.stdin, output: screen, terminal: process.stdin.isTTY });
  let first = address;
  let waiting = false;
  // someone stops halfway with Ctrl+D
  terminal.once('close', () => { if (waiting) process.exit(1); });
  const question = async (text: string, hidden = false) => {
    waiting = true;
    if (hidden) process.stdout.write(text);
    quiet = hidden;
    const answer = await terminal.question(hidden ? '' : text);
    quiet = waiting = false;
    if (hidden) console.log();
    return answer;
  };
  // an address on the command line answers the first question
  const ask: Ask = async (text, hidden) => { if (first) { const answer = first; first = undefined; return answer; } return question(text, hidden); };
  try {
    let what = given;
    if (!what) {
      names.forEach((n, i) => console.log(`${String(i + 1).padStart(2)}. ${CHOICES[n]!.name}`));
      const answer = (await question('Wat wil je verbinden? Nummer: ')).trim();
      what = names[Number(answer) - 1] ?? answer;
    }
    const { name, report } = await connectDevice(what, ask, DATA_DIR);
    console.log(`Gelukt. ${name} is verbonden${report.power ? ` en meldt nu ${Math.round(report.power.value)} W` : ''}. Start WattF opnieuw om het te zien.`);
  } catch (e) {
    console.error(`Niet gelukt, er is niets veranderd aan je apparaten: ${problemIn(e) ?? 'geen antwoord op dit adres'}${e instanceof Error && !(e instanceof z.ZodError) ? ` (${e.message})` : ''}`);
    process.exitCode = 1;
  } finally {
    terminal.close();
  }
}
