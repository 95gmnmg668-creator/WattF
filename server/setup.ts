import { join } from 'node:path';
import { Access } from './access.ts';
import { DATA_DIR, loadConfig, type Config } from './config.ts';
import { DishwasherStarter } from './control/dishwasher.ts';
import { homeConnectDishwasher } from './control/homeconnect.ts';
import { HueLamps } from './control/hue.ts';
import { CommandLog } from './control/log.ts';
import { Engine, type Sources } from './engine.ts';
import { FinishWatch } from './finish.ts';
import { History } from './history.ts';
import { Hub } from './hub.ts';
import { Recogniser } from './recogniser.ts';
import { Savings } from './savings.ts';
import { SettingsStore } from './settings.ts';
import { startFakeHome, type FakeHome } from './sim/devices.ts';
import { fetchMarket } from './sources/prices.ts';
import { fetchWeather } from './sources/weather.ts';
import { fileTokens, type TokenStore } from './tokens.ts';

/** Operates only what someone turned on in data/config.json, so by default nothing. */
function allowControl(config: Config, engine: Engine, hub: Hub, tokens: TokenStore, log: CommandLog) {
  const allowed = config.devices.flatMap((d) => (d.kind === 'dishwasher' && d.link?.type === 'homeconnect' && d.link.control ? [{ id: d.id, link: d.link, hours: d.run?.hours }] : []));
  // nothing ever calls these by itself: only a tap on the screen does
  for (const { id, link } of config.devices) if (link?.type === 'hue' && link.control) engine.lamps.set(id, new HueLamps({ host: link.host, key: link.key, log, device: id }));
  engine.operates([...allowed.map((d) => d.id), ...engine.lamps.keys()], log);
  for (const { id, link, hours } of allowed) {
    const starter = new DishwasherStarter({ device: id, machine: homeConnectDishwasher(link, tokens), log, hours, moment: (h) => engine.dishwasherMoment(h), clock: () => engine.now() });
    hub.onRead((d) => { starter.seen(d).catch((e: unknown) => console.warn(`Vaatwasser starten lukt niet: ${e instanceof Error ? e.message : String(e)}`)); });
  }
}

export interface Running { engine: Engine; fake: FakeHome | null; /** null in the example home. */ access: Access | null; stop(): Promise<void> }

/**
 * Starts WattF. Without data/config.json it runs on an imitated home on this computer and makes no
 * connection to any device in your home.
 */
export async function startWattf({ dir = DATA_DIR, sources = { market: fetchMarket, weather: fetchWeather }, clock, only, awake }: { dir?: string; sources?: Sources; clock?: () => number; /** Exactly these devices, whatever data/config.json says. */ only?: Config; /** Devices are left alone while this is false. */ awake?: () => boolean } = {}): Promise<Running> {
  const own = only ?? loadConfig(dir), demo = !own;
  const engine = new Engine({ demo, settings: new SettingsStore(demo ? null : dir), history: demo ? null : new History(dir), savings: new Savings(demo ? null : dir, (clock ?? Date.now)()), sources, clock });
  const fake = demo ? await startFakeHome(() => engine.house()) : null;
  const config = own ?? fake!.config, tokens = fake?.tokens ?? fileTokens(join(dir, 'tokens.json')), hub = new Hub(config, tokens, demo);
  engine.attach(config, hub);
  if (!demo) engine.recogniser = new Recogniser(dir, config.devices);
  if (!demo) {
    const finish = engine.finish = new FinishWatch(dir);
    hub.onRead((d) => { if (d.kind === 'dishwasher') finish.seen(d, d.seen!); });
    hub.onFail((d) => { if (d.kind === 'dishwasher') finish.silent(d, Date.now()); });
  }
  if (!demo) allowControl(config, engine, hub, tokens, new CommandLog(dir));
  await engine.start();
  // a recording that someone started goes on when the phone locks
  hub.start(awake && (() => awake() || !!engine.recogniser?.recording));
  return { engine, fake, access: demo ? null : new Access(dir), async stop() { hub.stop(); engine.stop(); await fake?.close(); } };
}
