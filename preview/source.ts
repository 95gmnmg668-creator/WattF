import { Engine } from '../server/engine.ts';
import type { Hub } from '../server/hub.ts';
import type { Config } from '../server/config.ts';
import { Savings } from '../server/savings.ts';
import { SettingsStore } from '../server/settings.ts';
import { EXAMPLES } from '../server/sim/house.ts';
import type { PriceResult } from '../server/sources/prices.ts';
import type { Chore } from '../shared/points.ts';
import { HOUR, localHour } from '../shared/time.ts';
import type { Station } from '../shared/station.ts';
import type { Device, LogbookWeek, Settings, StartLook, State, WeatherHour } from '../shared/types.ts';
import type { Previous, Reply } from '../shared/voice/answer.ts';
import recorded from './devices.json';

/** Made up: a preview has no server that can fetch the real orbit, so the times on the screen are only an example. */
export const station = async (): Promise<Station | null> => ({
  orbit: { EPOCH: '2027-01-02T00:00:00', MEAN_MOTION: 15.49, ECCENTRICITY: 0.0004, INCLINATION: 51.63, RA_OF_ASC_NODE: 320, ARG_OF_PERICENTER: 90, MEAN_ANOMALY: 270, BSTAR: 0.0002, MEAN_MOTION_DOT: 0.0001, MEAN_MOTION_DDOT: 0 },
  place: { lat: 52.1, lon: 5.2 }, example: true
});

interface Live { made: number; litres?: number; from: number; market: PriceResult; places: Record<string, { weather: WeatherHour[]; devices: number[][] }>; variants: Device[] }

/** The same calculations as on the server, in the browser, with recorded answers of the imitated devices. */
const { config, variants, days } = recorded as unknown as { config: Config; variants: Device[]; days: Record<string, number[][]> };
// made by preview/live.ts, and absent when the weather could not be fetched
const live = Object.values(import.meta.glob<Live>('./live.json', { eager: true, import: 'default' }))[0];
const home: Config = { ...config, devices: config.devices.map((d) => (d.kind === 'boiler' ? { ...d, litres: live?.litres } : d)) };
const settings = new SettingsStore(null);

/** Hours that still have a day of recorded weather ahead of them; after that only the example days remain. */
const fresh = () => !!live && Date.now() >= live.from && Date.now() < live.from + 36 * HOUR;

const storage = {
  read: () => { try { return localStorage.getItem('wattf-plaats'); } catch { return null; } },
  write: (name: string) => { try { localStorage.setItem('wattf-plaats', name); } catch { /* not kept */ } }
};
const names = Object.keys(live?.places ?? {}), saved = storage.read();
let place = saved && names.includes(saved) ? saved : 'Utrecht';

async function start(day: string | null, hour: number | null): Promise<Engine> {
  const now = live?.places[place];
  const engine = new Engine({
    demo: true, settings, history: null, savings: new Savings(null, 0),
    sources: { market: async () => { if (!live) throw new Error('geen server'); return live.market; }, weather: async () => now?.weather ?? [] }
  });
  const answers = () => {
    const example = engine.demo!.day;
    if (example) return days[example]![Math.floor(localHour(engine.now()))]!.map((i) => variants[i]!);
    return (now?.devices[Math.floor((engine.now() - live!.from) / HOUR)] ?? []).map((i) => live!.variants[i]!);
  };
  engine.attach(home, { devices: answers, onRead: () => {} } as unknown as Hub);
  engine.show(day, hour);
  if (live) await engine.refresh();
  return engine;
}

let engine = start(fresh() ? null : 'zon', null);

/** Towns to choose from for the real weather. */
export const places = {
  names: () => (fresh() ? names : []),
  current: () => place,
  made: () => live?.made ?? null,
  pick(name: string) {
    place = name;
    storage.write(name);
    engine = start(null, null);
  }
};

export const ask = async (text: string, previous: Previous): Promise<Reply> => (await engine).ask(text, previous);

/** There is no logbook in the preview. */
export const logbook = async (): Promise<LogbookWeek | null> => null;
export const oops = async (): Promise<void> => {};

/** Nothing can be started in the preview. */
export const look = async (): Promise<StartLook | string> => 'Kan niet in het voorbeeld.';
export const confirmStart = async (): Promise<string | null> => 'Kan niet in het voorbeeld.';
export const enterCode = async (): Promise<string | null> => null;
export interface Admitted { id: string; name: string; added: number; seen: number | null; own: boolean }
export const admitted = async (): Promise<Admitted[] | null> => null;
export const lookForUpdate = async () => null;
export const approve = async (): Promise<string | null> => 'Kan niet in het voorbeeld.';
export const linkCalendar = async (): Promise<string | null> => null;
export const saveBins = async (): Promise<string | null> => 'Kan niet in het voorbeeld.';
export const suggestPlaces = async (): Promise<string[]> => [];
export const findRoad = async (): Promise<string> => 'Kan niet in het voorbeeld.';
export const saveTrip = async (): Promise<string | null> => 'Kan niet in het voorbeeld.';
export const confirmStop = async (): Promise<string | null> => 'Kan niet in het voorbeeld.';

export async function request(path: string, body?: unknown): Promise<State> {
  let e = await engine;
  if (path === '/api/settings') settings.update(body as Partial<Settings>);
  if (path === '/api/heating') {
    const { id, yes } = body as { id: string; yes: boolean };
    e.answerHeating(id, yes);
  }
  if (path === '/api/bins') {
    const tap = body as { out: string } | { in: string };
    if ('in' in tap) e.bins.bringIn(tap.in); else e.bins.putOut(tap.out);
  }
  if (path === '/api/trips') e.leave((body as { leave: number }).leave);
  if (path === '/api/tasks') {
    const { id, done } = body as { id: number; done: boolean };
    e.tasks.tick(id, done, e.now());
  }
  if (path === '/api/points') {
    const tap = body as { name: string; chore: Chore; day?: string } | { remove: number };
    if ('remove' in tap) e.points.take(tap.remove);
    else e.points.give(tap.name, tap.chore, e.now(), tap.day);
  }
  if (path === '/api/tv') await e.turnOff((body as { device: string }).device);
  if (path === '/api/demo') {
    const { day, hour } = body as { day: string | null; hour: number | null };
    e.show(day && day in EXAMPLES ? day : fresh() ? null : 'zon', hour);
  } else if (!e.demo!.day && !fresh()) {
    engine = start('zon', null);
    e = await engine;
  }
  return e.state();
}
