// Shows your own use from the HomeWizard P1 meter, and touches nothing else in the home unless someone links the dishwasher, the boiler, the solar panels, the lamps or a television.
//   npm run meter
//   npm run meter -- apparaat     add an appliance by name, to recognise it on the meter
//   npm run meter -- vaatwasser   also look at the Bosch dishwasher, and start it by tapping on the screen if someone wants that
//   npm run meter -- boiler       also look at a Daikin heat pump and its air conditioners, and operate them once someone turns that on in the settings
//   npm run meter -- zonnepanelen  also look at what the solar panels gave, through SolarEdge
//   npm run meter -- lampen       also switch Philips Hue lamps, by tapping on the screen
//   npm run meter -- tv           also look at LG televisions, and switch them off by tapping on the screen
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { baseUrl, isHome, localJson } from './adapters/http.ts';
import { findAircos, onecta, pairOnecta } from './adapters/onecta.ts';
import { pairSolaredge, solaredgeCloud } from './adapters/solaredge-cloud.ts';
import { createAdapter } from './adapters/index.ts';
import { createApp } from './app.ts';
import { knownBridge, linkBridge } from './lamps.ts';
import { Backup } from './backup.ts';
import { DATA_DIR, parseConfig } from './config.ts';
import { pairHomeConnect } from './connect.ts';
import type { Sources } from './engine.ts';
import { codeLines, serve } from './serve.ts';
import { startWattf } from './setup.ts';
import { fileTokens, readJson, writeSafely } from './tokens.ts';
import { linkTvs, type Tv } from './tvs.ts';
import { Updater } from './update.ts';
import { VersionWatch } from './version.ts';

/** Without a screen that asks for this long, WattF reads only what the settings allow. */
const ASLEEP_AFTER = 120_000;

/** Refuses anything that does not say itself that it is a P1 meter. Only asks, like everything here. */
export async function checkMeter(host: string) {
  const { hostname } = new URL(baseUrl(host, 'http'));
  if (!isHome(hostname)) throw new Error('dit adres ligt niet in je eigen netwerk');
  const { product_type } = z.object({ product_type: z.string() }).parse(await localJson(`${baseUrl(host, 'http')}/api`));
  if (product_type !== 'HWE-P1') throw new Error('op dit adres zit geen P1-meter');
}

/** No answer at all, unlike an answer that is not from a P1 meter. */
export const unreachable = (e: unknown) => e instanceof Error && ('code' in e || e.message === 'geen antwoord');

/** When these run is a choice, so WattF can say when to wait. They have no link: nothing is read from them. */
const HOUSEHOLD = [{ id: 'washer', kind: 'washer', name: 'Wasmachine' }, { id: 'dryer', kind: 'dryer', name: 'Droger' }, { id: 'dishwasher', kind: 'dishwasher', name: 'Vaatwasser' }, { id: 'oven', kind: 'oven', name: 'Oven' }];

/** An appliance that someone adds by name, to recognise it in the readings of the meter. */
export function ownAppliance(name: string) {
  const slug = name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug ? { id: `eigen-${slug}`, kind: 'other', name } : null;
}

/** What data/meter/meter.json holds. The login itself is in data/meter/tokens.json. */
const savedSchema = z.object({ host: z.string(), dishwasher: z.object({ clientId: z.string(), button: z.boolean().optional() }).optional(), boiler: z.object({ clientId: z.string(), clientSecret: z.string(), litres: z.number().positive().optional() }).optional(), aircos: z.array(z.object({ gateway: z.string(), name: z.string() })).optional(), solar: z.object({ clientId: z.string(), clientSecret: z.string(), site: z.string() }).optional(), lamps: z.boolean().optional(), extra: z.array(z.string()).optional(), tvs: z.array(z.object({ host: z.string(), port: z.number().optional(), secure: z.boolean().optional(), name: z.string(), control: z.boolean() })).optional() });

/** Logs in at Home Connect and reads the dishwasher once. Without `button` it asks only the right to look, so WattF cannot start it with this login. */
export async function linkDishwasher(clientId: string, dir: string, base?: string, button = false) {
  const tokens = fileTokens(join(dir, 'tokens.json'));
  await pairHomeConnect(clientId, tokens, base, button);
  await createAdapter(dishwasherLink(clientId, base), tokens).read();
}

const dishwasherLink = (clientId: string, base = 'https://api.home-connect.com', button = false) => ({ type: 'homeconnect' as const, clientId, appliance: 'Dishwasher', base, control: false, button });

const DAIKIN = { base: 'https://api.onecta.daikineurope.com', login: 'https://idp.onecta.daikineurope.com/v1/oidc' };
type Boiler = { clientId: string; clientSecret: string; litres?: number } & Partial<typeof DAIKIN>;

/** Logs in at Daikin and reads the boiler once. */
export async function linkBoiler(boiler: Boiler, dir: string, ask: (question: string) => Promise<string>) {
  const tokens = fileTokens(join(dir, 'tokens.json')), options = { ...DAIKIN, ...boiler };
  await pairOnecta(options, tokens, ask);
  return onecta(options, tokens).read();
}

const SOLAREDGE = { base: 'https://monitoringapi.solaredge.com/v2', connect: 'https://connect.solaredge.com' };
type Solar = { clientId: string; clientSecret: string; site: string } & Partial<typeof SOLAREDGE>;

/** Logs in at SolarEdge and reads the panels once. */
export async function linkSolar(login: Omit<Solar, 'site'>, dir: string, ask: Parameters<typeof pairSolaredge>[2]) {
  const tokens = fileTokens(join(dir, 'tokens.json')), options = { ...SOLAREDGE, ...login }, site = await pairSolaredge(options, tokens, ask);
  return { solar: { ...login, site }, report: await solaredgeCloud({ ...options, site }, tokens).read() };
}

type Airco = { gateway: string; name: string };

/** The air conditioners in the same Daikin account. Without an answer: those of the last time, with the names they had. */
export async function knownAircos(boiler: Boiler, dir: string, before: Airco[] = []): Promise<Airco[]> {
  try {
    const found = await findAircos({ ...DAIKIN, ...boiler }, fileTokens(join(dir, 'tokens.json')));
    return found.map((a) => ({ ...a, name: a.name || (before.find((b) => b.gateway === a.gateway)?.name ?? '') }));
  } catch (e) {
    console.warn(`Airco's zoeken lukt nu niet: ${e instanceof z.ZodError ? 'onverwacht antwoord' : e instanceof Error ? e.message : String(e)}`);
    return before;
  }
}

interface MeterOptions { /** Names of appliances that someone added. */ extra?: string[]; dir?: string; sources?: Sources; now?: () => number; /** The time for prices and plans, for tests. */ clock?: () => number; /** Also looks at the dishwasher, once someone has linked it. */ dishwasher?: { clientId: string; base?: string; /** Someone may start it on the screen. */ button?: boolean }; /** The same for the boiler. */ boiler?: Boiler; /** In the same Daikin account as the boiler. */ aircos?: Airco[]; /** What the solar panels gave, through SolarEdge. */ solar?: Solar; /** Also shows the lamps, and switches one when someone taps it. */ bridge?: { host: string; key: string } | null; /** LG televisions. */ tvs?: Tv[]; version?: VersionWatch }

/** WattF with the P1 meter, and the dishwasher, the boiler, the lamps and the televisions if someone linked them. A data/config.json with other devices is not used. */
export async function startMeter(host: string, { dir = join(DATA_DIR, 'meter'), sources, now = Date.now, clock, dishwasher, boiler, aircos = [], solar, bridge, extra = [], tvs = [], version }: MeterOptions = {}) {
  let seen = -Infinity;
  const household = HOUSEHOLD.map((d) => (dishwasher && d.kind === 'dishwasher' ? { ...d, link: dishwasherLink(dishwasher.clientId, dishwasher.base, dishwasher.button) } : d));
  const { litres, ...login } = boiler ?? {}, onecta = { type: 'onecta', ...login };
  // one answer from Daikin holds all of them
  const tank = boiler ? [{ id: 'boiler', kind: 'boiler', name: 'Boiler', litres, link: { ...onecta, part: 'tank' } }, { id: 'heating', kind: 'heatpump', name: 'Verwarming', link: { ...onecta, part: 'home' } },
    ...aircos.map(({ gateway, name }, i) => ({ id: `airco-${gateway.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12)}`, kind: 'airco', name: /airco/i.test(name) ? name : `Airco ${name || i + 1}`, link: { ...onecta, part: 'airco', gateway } }))] : [];
  const only = parseConfig({ devices: [{ id: 'p1', kind: 'grid', name: 'Slimme meter', link: { type: 'homewizard', host } }, ...household, ...extra.flatMap((name) => ownAppliance(name) ?? []), ...tank, ...(solar ? [{ id: 'solar', kind: 'solar', name: 'Zonnepanelen', link: { type: 'solaredge-cloud', ...solar } }] : []), ...(bridge ? [{ id: 'lights', kind: 'lights', name: 'Verlichting', link: { type: 'hue', ...bridge, control: true } }] : []),
    ...tvs.map(({ name, ...link }, i) => ({ id: `tv-${i + 1}`, kind: 'tv', name, link: { type: 'webos', ...link } }))] });
  const running = await startWattf({ dir, sources, clock, only, version, awake: () => now() - seen < ASLEEP_AFTER });
  running.engine.backup = new Backup(dir, { host, extra });
  return { ...running, asked: () => { seen = now(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = join(DATA_DIR, 'meter'), file = join(dir, 'meter.json'), found = savedSchema.safeParse(readJson(file)), saved = found.success ? found.data : null;
  const [given] = process.argv.slice(2), linking = given === 'vaatwasser' || given === 'boiler' || given === 'zonnepanelen' || given === 'lampen' || given === 'tv' || given === 'apparaat', home = join(DATA_DIR, 'lampen');
  const ask = async (question: string, signal?: AbortSignal) => {
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return (await (signal ? terminal.question(question, { signal }) : terminal.question(question))).trim();
    } finally {
      terminal.close();
    }
  };
  /** Does not show what someone types or pastes, so a secret never ends up in a screenshot. */
  const askHidden = async (question: string) => {
    process.stdout.write(question);
    const terminal = createInterface({ input: process.stdin, output: new Writable({ write: (_chunk, _encoding, done) => done() }), terminal: process.stdin.isTTY });
    terminal.once('SIGINT', () => process.exit(1));
    const answer = (await terminal.question('')).trim();
    terminal.close();
    console.log();
    return answer;
  };
  /** Started by the computer itself, without anyone to answer a question. */
  const service = !!process.env.WATTF_SERVICE;
  if (service && !saved) { console.error('Er is nog geen P1-meter ingevuld.'); process.exit(1); }
  const host = (!linking && given) || saved?.host || await ask('IP-adres van je P1-meter: ');
  try {
    await checkMeter(host);
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    // after a power cut the meter or the wifi may come back later than WattF. An answer from something else stays wrong
    if (service && saved && unreachable(e)) console.warn(`De P1-meter antwoordt nog niet: ${text}. WattF blijft het proberen.`);
    else {
      console.error(`Niet gelukt, er is niets veranderd: ${text.includes('403') ? 'de lokale API van de P1-meter staat uit' : e instanceof z.ZodError || e instanceof SyntaxError ? 'op dit adres zit geen P1-meter' : text}`);
      console.error(process.env.WATTF_ONCE ? 'Ander adres proberen? Typ wattf adres en daarachter het adres.' : 'Ander adres proberen? Typ npm run meter -- en daarachter het adres.');
      process.exit(1);
    }
  }
  let dishwasher = saved?.dishwasher, boiler = saved?.boiler;
  if (given === 'vaatwasser') {
    try {
      const known = saved?.dishwasher?.clientId;
      const clientId = await ask(`Client ID van developer.home-connect.com${known ? ', of Enter voor dezelfde als de vorige keer' : ''}: `) || known || '';
      const button = /^ja$/i.test(await ask('Wil je de vaatwasser ook kunnen starten vanaf het scherm? Typ ja, of druk op Enter voor alleen meekijken: '));
      await linkDishwasher(clientId, dir, undefined, button);
      dishwasher = { clientId, button };
      console.log(button ? 'Gelukt. Starten doe je bij Apparaten, Vaatwasser. WattF doet dat nooit vanzelf.' : 'Gelukt. WattF kijkt mee met de vaatwasser en kan hem niet starten.');
    } catch (e) {
      console.error(`De vaatwasser koppelen lukt niet, er is niets aan veranderd: ${e instanceof z.ZodError ? 'Home Connect gaf een onverwacht antwoord' : e instanceof Error ? e.message : String(e)}`);
      console.error('Zonder vaatwasser verder? Typ npm run meter.');
      process.exit(1);
    }
  }
  if (given === 'boiler') {
    try {
      const clientId = await ask('Client ID van developer.cloud.daikineurope.com: ');
      const clientSecret = await askHidden('Client Secret, je ziet niet wat je plakt: ');
      const litres = Number((await ask('Hoeveel liter is je boiler? Weet je het niet, druk dan op Enter: ')).replace(/[^0-9]/g, ''));
      boiler = { clientId, clientSecret, ...(litres > 0 ? { litres } : {}) };
      const { temperature } = await linkBoiler(boiler, dir, ask);
      console.log(`Gelukt. ${temperature == null ? '' : `Het water is ${temperature} graden. `}WattF kijkt mee met de boiler en verandert er niets aan.`);
    } catch (e) {
      console.error(`De boiler koppelen lukt niet, er is niets aan veranderd: ${e instanceof z.ZodError ? 'Daikin gaf een onverwacht antwoord' : e instanceof Error ? e.message : String(e)}`);
      console.error('Nog eens proberen? Typ npm run meter -- boiler. Zonder boiler verder? Typ npm run meter.');
      process.exit(1);
    }
  }
  let solar = saved?.solar;
  if (given === 'zonnepanelen') {
    try {
      const clientId = await ask('Client ID van developer.solaredge.com: ');
      const clientSecret = await askHidden('Client Secret, je ziet niet wat je plakt: ');
      // what was pasted stays hidden, its length shows whether it was cut off or pasted twice
      console.log(`Client Secret ontvangen, ${clientSecret.length} tekens.${clientSecret === clientId ? ' Dit is de Client ID, niet het Secret.' : ''}`);
      const linked = await linkSolar({ clientId, clientSecret }, dir, ask), { today } = linked.report;
      solar = linked.solar;
      console.log(`\nGelukt. ${today == null ? '' : `Je panelen gaven vandaag tot nu toe ${today.toFixed(1).replace('.', ',')} kWh. `}WattF kijkt alleen mee.`);
    } catch (e) {
      console.error(`\nDe zonnepanelen koppelen lukt niet, er is niets aan veranderd: ${e instanceof z.ZodError ? `SolarEdge gaf een onverwacht antwoord (${e.issues.slice(0, 3).map((i) => i.path.join('.')).join(', ')})` : e instanceof Error ? e.message : String(e)}`);
      console.error('Nog eens proberen? Typ npm run meter -- zonnepanelen. Zonder zonnepanelen verder? Typ npm run meter.');
      process.exit(1);
    }
  }
  let bridge = saved?.lamps ? knownBridge(home) : null;
  if (given === 'lampen') {
    try {
      bridge = await linkBridge(home, { ask, say: console.log });
      console.log('Gelukt. Je zet lampen aan en uit bij Apparaten, Verlichting. WattF doet dat nooit vanzelf.');
    } catch (e) {
      console.error(`De lampen koppelen lukt niet, er is geen lamp veranderd: ${e instanceof z.ZodError ? 'de bridge gaf een onverwacht antwoord' : e instanceof Error ? e.message : String(e)}`);
      console.error('Zonder lampen verder? Typ npm run meter.');
      process.exit(1);
    }
  }
  const extra = saved?.extra ?? [];
  if (given === 'apparaat') {
    const name = (await ask('Hoe heet het apparaat? ')).slice(0, 20).trim(), made = ownAppliance(name);
    if (!made || extra.some((e) => ownAppliance(e)?.id === made.id)) console.log(made ? `${name} staat er al bij.` : 'Zonder naam komt er niets bij.');
    else {
      extra.push(name);
      console.log(`${name} staat nu bij Apparaten. Neem daar een beurt op om hem te leren herkennen.`);
    }
  }
  const tvs = given === 'tv' ? await linkTvs(saved?.tvs ?? [], fileTokens(join(dir, 'tokens.json')), { ask, say: console.log }) : saved?.tvs ?? [];
  const aircos = boiler && await knownAircos(boiler, dir, saved?.aircos);
  writeSafely(file, JSON.stringify({ host, dishwasher, boiler, aircos, solar, lamps: !!bridge, extra, tvs }));
  // on the Raspberry Pi: the questions are done, the service takes it from here
  if (process.env.WATTF_ONCE) process.exit(0);
  const updater = service && process.env.WATTF_STATUS ? new Updater(join(DATA_DIR, 'update-request'), process.env.WATTF_STATUS) : null;
  const running = await startMeter(host, { dishwasher, boiler, aircos, solar, bridge, extra, tvs, version: new VersionWatch(undefined, undefined, updater) });
  const others = [dishwasher && 'je vaatwasser via Home Connect op internet', boiler && `je boiler${aircos?.length ? ', airco’s' : ''} en verwarming via Daikin op internet`, solar && 'je zonnepanelen via SolarEdge op internet', bridge && 'je lampen', tvs.length > 0 && 'je LG-tv’s'].filter((o) => !!o);
  serve(createApp(running, join(import.meta.dirname, '..', 'dist'), running.asked), process.env.HOST ?? '0.0.0.0', [
    `WattF leest alleen ${new Intl.ListFormat('nl').format(['je P1-meter', ...others as string[]])}. Prijzen en weer komen van internet.`,
    running.engine.settings.current.keepReading ? `De meter${boiler ? ', de boiler en wat er verder via Daikin gekoppeld is, leest' : ' leest'} WattF ook als er geen scherm openstaat. Uitzetten kan bij Instellingen.` : 'Lezen gebeurt alleen zolang het scherm ergens open is of je een apparaat opneemt.',
    ...(bridge ? ['Een lamp gaat alleen aan of uit als iemand op het scherm tikt.'] : []),
    ...(dishwasher?.button ? ['De vaatwasser start alleen als iemand dat op het scherm bevestigt.'] : []),
    ...(tvs.some((t) => t.control) ? ['Een tv gaat alleen uit als iemand op het scherm tikt.'] : []),
    ...(boiler ? [running.engine.settings.current.operateDaikin ? 'Je Daikin-apparaten verandert WattF alleen als iemand op het scherm tikt, of op een moment dat iemand daar voor de boiler koos. Uitzetten kan bij Instellingen.' : 'Je Daikin-apparaten bedienen staat uit. Aanzetten kan bij Instellingen.'] : []),
    bridge || boiler || dishwasher?.button || tvs.some((t) => t.control) ? 'Verder verandert WattF niets.' : 'WattF verandert niets aan je apparaten.',
    ...codeLines(running.access),
    'Stoppen: Control en C, of sluit dit venster.'
  ], () => running.stop());
}
