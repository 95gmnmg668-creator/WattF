import { Engine } from '../server/engine.ts';
import type { Hub } from '../server/hub.ts';
import type { Config } from '../server/config.ts';
import { SettingsStore } from '../server/settings.ts';
import { EXAMPLES } from '../server/sim/house.ts';
import { localHour } from '../shared/time.ts';
import type { Context } from '../shared/voice/answer.ts';
import type { Device, Settings, State } from '../shared/types.ts';
import recorded from './devices.json';

/** The same calculations as on the server, in the browser, with recorded answers of the imitated devices. */
const { config, variants, days } = recorded as unknown as { config: Config; variants: Device[]; days: Record<string, number[][]> };
const engine = new Engine({ demo: true, settings: new SettingsStore(null), history: null, sources: { market: () => Promise.reject(new Error('geen server')), weather: () => Promise.reject(new Error('geen server')) } });
const demo = engine.demo!;
demo.day = 'mist';
engine.attach(config, { devices: () => days[demo.day!]![Math.floor(localHour(engine.now()))]!.map((i) => variants[i]!) } as unknown as Hub);

/** For the voice trial, which talks as if WattF can already control devices. */
export const ask = (text: string, context: Context) => engine.ask(text, { ...context, control: true });

export async function request(path: string, body?: unknown): Promise<State> {
  if (path === '/api/settings') engine.settings.update(body as Partial<Settings>);
  if (path === '/api/demo') {
    const { day, hour } = body as { day: string | null; hour: number | null };
    Object.assign(demo, { day: day && day in EXAMPLES ? day : 'mist', hour });
  }
  return engine.state();
}
