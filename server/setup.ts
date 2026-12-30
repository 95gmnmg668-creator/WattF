import { join } from 'node:path';
import { complain, onComplaint } from './complain.ts';
import type { Kind } from '../shared/types.ts';
import { Access } from './access.ts';
import { KeepAwake } from './awake.ts';
import { BinBox } from './bins.ts';
import { PointBox } from './points.ts';
import { TaskBox } from './tasks.ts';
import { TripBox, type Roads } from './trips.ts';
import { CalendarBox } from './calendar.ts';
import { DATA_DIR, loadConfig, type Config } from './config.ts';
import { BoostRunner } from './control/boost.ts';
import { StartButton } from './control/button.ts';
import { DishwasherStarter } from './control/dishwasher.ts';
import { homeConnectDishwasher } from './control/homeconnect.ts';
import { HeatingRunner } from './control/heating.ts';
import { HueLamps } from './control/hue.ts';
import { OnectaControl } from './control/onecta.ts';
import { CommandLog } from './control/log.ts';
import { Television } from './control/webos.ts';
import { Engine, type Sources } from './engine.ts';
import { FinishWatch } from './finish.ts';
import { History } from './history.ts';
import { Hub } from './hub.ts';
import { Logbook } from './logbook.ts';
import { Months } from './months.ts';
import { Readings } from './readings.ts';
import { Recogniser } from './recogniser.ts';
import { Savings } from './savings.ts';
import { SettingsStore } from './settings.ts';
import { startFakeHome, type FakeHome } from './sim/devices.ts';
import { fetchMarket } from './sources/prices.ts';
import { StationKeeper } from './sources/station.ts';
import { fetchMonth } from './sources/climate.ts';
import { fetchRain } from './sources/rain.ts';
import { fetchThunder, fetchWeather } from './sources/weather.ts';
import { fileTokens, type TokenStore } from './tokens.ts';
import { Usage } from './usage.ts';
import type { VersionWatch } from './version.ts';

/** Operates only what someone turned on, in data/config.json or in the settings, so by default nothing. */
function allowControl(dir: string, config: Config, engine: Engine, hub: Hub, tokens: TokenStore, log: CommandLog) {
  const allowed = config.devices.flatMap((d) => (d.kind === 'dishwasher' && d.link?.type === 'homeconnect' && d.link.control ? [{ id: d.id, link: d.link, hours: d.run?.hours }] : []));
  // nothing ever calls these by itself: only a tap on the screen does
  for (const { id, link } of config.devices) if (link?.type === 'hue' && link.control) engine.lamps.set(id, new HueLamps({ host: link.host, key: link.key, log, device: id }));
  for (const { id, link, run } of config.devices) if (link?.type === 'homeconnect' && link.button) engine.starts.set(id, new StartButton({
    device: id, machine: homeConnectDishwasher(link, tokens), log, hours: run?.hours, cheaper: (h) => engine.dishwasherCheaper(h), clock: () => engine.now(), done: () => void hub.refresh(id), stopped: () => engine.finish?.stopped()
  }));
  // these wait for the setting on the screen, which is off by default
  for (const { id, link } of config.devices) if (link?.type === 'onecta') engine.climate.set(id, new OnectaControl({ device: id, part: link.part, gateway: link.gateway, link, tokens, log, looked: () => hub.refresh(id) }));
  // only these two happen later than the tap itself, and only for the moment that someone chose
  const boiler = config.devices.find((d) => d.kind === 'boiler' && d.link?.type === 'onecta'), control = boiler && engine.climate.get(boiler.id);
  if (control) engine.boost = new BoostRunner({
    dir, control, log, allowed: () => engine.settings.current.operateDaikin, clock: () => engine.now(),
    done: (b) => { if (b.outcome === 'done' && b.asked) engine.earned('boiler', b.gain); }
  });
  if (control) hub.onRead((d) => { if (d.id === boiler.id) engine.boost!.seen(d.report.target); });
  const pump = config.devices.find((d) => d.kind === 'heatpump' && d.link?.type === 'onecta'), thermostat = pump && engine.climate.get(pump.id);
  if (thermostat) {
    engine.heater = new HeatingRunner({
      dir, control: thermostat, log, allowed: () => engine.settings.current.operateDaikin, clock: () => engine.now(),
      done: (s) => { if (s.outcome === 'done') engine.earned('heating', s.gain); }
    });
    hub.onRead((d) => { if (d.id === pump.id) engine.heater!.seen(d.report.target); });
  }
  for (const { id, link } of config.devices) if (link?.type === 'webos' && link.control) engine.tvs.set(id, new Television({ ...link, device: id, tokens, log }));
  engine.operates([...allowed.map((d) => d.id), ...engine.starts.keys(), ...engine.lamps.keys(), ...engine.tvs.keys()], log);
  for (const { id, link, hours } of allowed) {
    const starter = new DishwasherStarter({ device: id, machine: homeConnectDishwasher(link, tokens), log, hours, moment: (h) => engine.dishwasherMoment(h), clock: () => engine.now() });
    hub.onRead((d) => { starter.seen(d).catch((e: unknown) => complain('Vaatwasser starten lukt niet', e)); });
  }
}

/** Read on while no screen is open, if someone wants that. The dishwasher and the lamps are not: nobody agreed to that. */
const BACKGROUND = new Set<Kind>(['grid', 'boiler', 'heatpump', 'airco']);

export interface Running { engine: Engine; fake: FakeHome | null; /** null in the example home. */ access: Access | null; /** The orbit of the space station. */ station: StationKeeper; version?: VersionWatch; stop(): Promise<void> }

/**
 * Starts WattF. Without data/config.json it runs on an imitated home on this computer and makes no
 * connection to any device in your home.
 */
export async function startWattf({ dir = DATA_DIR, sources = { market: fetchMarket, weather: fetchWeather, thunder: fetchThunder, rain: fetchRain, month: fetchMonth }, roads, clock, only, awake, mac = new KeepAwake(), version }: { mac?: KeepAwake; /** Left out in tests: it asks GitHub. */ version?: VersionWatch; dir?: string; sources?: Sources; /** Where the addresses and the traffic come from. */ roads?: Roads; clock?: () => number; /** Exactly these devices, whatever data/config.json says. */ only?: Config; /** Devices are left alone while this is false, except those of BACKGROUND when the settings say so. */ awake?: () => boolean } = {}): Promise<Running> {
  const own = only ?? loadConfig(dir), demo = !own;
  // first, so that it also hears about a damaged file
  const logbook = demo ? null : new Logbook(dir), quiet = logbook && onComplaint((what, e) => logbook.error(what, e)), fallen = (e: unknown) => logbook?.crash(e);
  // only listens: Node still stops, as it did before
  if (logbook) process.on('uncaughtExceptionMonitor', fallen);
  const engine = new Engine({ demo, settings: new SettingsStore(demo ? null : dir), history: demo ? null : new History(dir), savings: new Savings(demo ? null : dir, (clock ?? Date.now)()), sources, clock });
  const fake = demo ? await startFakeHome(() => engine.house()) : null;
  const config = own ?? fake!.config, tokens = fake?.tokens ?? fileTokens(join(dir, 'tokens.json')), hub = new Hub(config, tokens, demo);
  engine.attach(config, hub);
  if (logbook) {
    engine.logbook = logbook;
    logbook.knows(config);
    hub.onRead((d) => logbook.works(d.id));
    hub.onFail((d, e) => logbook.fails(d.id, e));
    logbook.started(version?.current?.at ?? null);
  }
  if (!demo) engine.recogniser = new Recogniser(dir, config.devices);
  if (!demo) engine.usage = new Usage(dir);
  if (!demo) engine.months = new Months(dir);
  if (!demo) engine.calendar = new CalendarBox(dir);
  if (!demo) engine.bins = new BinBox(dir);
  if (!demo) engine.tasks = new TaskBox(dir);
  if (!demo) engine.points = new PointBox(dir);
  if (!demo) engine.trips = new TripBox(dir, roads);
  if (!demo) {
    const finish = engine.finish = new FinishWatch(dir);
    hub.onRead((d) => { if (d.kind === 'dishwasher') finish.seen(d, d.seen!); });
    hub.onFail((d) => { if (d.kind === 'dishwasher') finish.silent(d, Date.now()); });
  }
  const readings = demo ? null : new Readings(dir, Date.now()), { settings } = engine;
  if (readings) hub.onRead((d) => readings.add(d));
  if (awake && readings) {
    const sync = settings.changed = () => mac.set(settings.current.keepReading && settings.current.keepAwake);
    sync();
    engine.background = (now) => ({ missed: readings.missedToday(now), mac: mac.possible, awake: mac.on });
  }
  if (!demo) {
    const commands = new CommandLog(dir);
    commands.ended = (c) => logbook?.command(c);
    allowControl(dir, config, engine, hub, tokens, commands);
  }
  if (version) { engine.version = () => version.current; version.start(); }
  await engine.start();
  // a recording that someone started goes on when the phone locks
  hub.start(awake && ((kind) => awake() || !!engine.recogniser?.recording || (settings.current.keepReading && BACKGROUND.has(kind))));
  return { engine, fake, version, station: new StationKeeper(demo ? null : dir), access: demo ? null : new Access(dir), async stop() { for (const c of engine.climate.values()) c.close(); version?.stop(); hub.stop(); engine.stop(); readings?.close(); mac.set(false); process.off('uncaughtExceptionMonitor', fallen); quiet?.(); logbook?.close(); await fake?.close(); } };
}
