import { join } from 'node:path';
import { DATA_DIR, loadConfig, type Config } from './config.ts';
import { Engine, type Sources } from './engine.ts';
import { History } from './history.ts';
import { Hub } from './hub.ts';
import { Savings } from './savings.ts';
import { SettingsStore } from './settings.ts';
import { startFakeHome, type FakeHome } from './sim/devices.ts';
import { fetchMarket } from './sources/prices.ts';
import { fetchWeather } from './sources/weather.ts';
import { fileTokens } from './tokens.ts';

export interface Running { engine: Engine; fake: FakeHome | null; stop(): Promise<void> }

/**
 * Starts WattF. Without data/config.json it runs on an imitated home on this computer and makes no
 * connection to any device in your home.
 */
export async function startWattf({ dir = DATA_DIR, sources = { market: fetchMarket, weather: fetchWeather }, clock, only, awake }: { dir?: string; sources?: Sources; clock?: () => number; /** Exactly these devices, whatever data/config.json says. */ only?: Config; /** Devices are left alone while this is false. */ awake?: () => boolean } = {}): Promise<Running> {
  const own = only ?? loadConfig(dir), demo = !own;
  const engine = new Engine({ demo, settings: new SettingsStore(demo ? null : dir), history: demo ? null : new History(dir), savings: new Savings(demo ? null : dir, (clock ?? Date.now)()), sources, clock });
  const fake = demo ? await startFakeHome(() => engine.house()) : null;
  const config = own ?? fake!.config, hub = new Hub(config, fake?.tokens ?? fileTokens(join(dir, 'tokens.json')), demo);
  engine.attach(config, hub);
  await engine.start();
  hub.start(awake);
  return { engine, fake, async stop() { hub.stop(); engine.stop(); await fake?.close(); } };
}
