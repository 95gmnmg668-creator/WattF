import { Locked } from './access.ts';
import { renew } from './renew.ts';
import type { Point, RoadMap } from '../../shared/map.ts';
import type { Station } from '../../shared/station.ts';
import type { LogbookWeek, StartLook, State } from '../../shared/types.ts';
import type { Previous, Reply } from '../../shared/voice/answer.ts';

/** Talks to the WattF server. The preview without a server uses preview/source.ts instead. */
export async function request(path: string, body?: unknown): Promise<State> {
  const res = await fetch(path, body === undefined ? { signal: AbortSignal.timeout(10_000) } : { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  if (res.status === 401) throw new Locked();
  if (!res.ok) throw new Error(`status ${res.status}`);
  renew(res.headers.get('x-wattf-version'));
  return res.json() as Promise<State>;
}

/** The last week of the logbook. null when WattF does not answer. */
export async function logbook(): Promise<LogbookWeek | null> {
  const res = await fetch('/api/logbook', { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  return res?.ok ? res.json() as Promise<LogbookWeek> : null;
}

/** Hands an error of the screen to the logbook of WattF. */
export const oops = async (text: string): Promise<void> => { await fetch('/api/oops', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(10_000) }).catch(() => null); };

/** The orbit of the space station and the town to look from. null when it is not known. */
export async function station(): Promise<Station | null> {
  const res = await fetch('/api/station', { signal: AbortSignal.timeout(12_000) });
  return res.ok ? res.json() as Promise<Station | null> : null;
}

/** Asks WattF something in ordinary words. */
export async function ask(text: string, previous: Previous): Promise<Reply> {
  const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, previous }), signal: AbortSignal.timeout(10_000) });
  if (res.status === 401) throw new Locked();
  if (!res.ok) throw new Error(`status ${res.status}`);
  return res.json() as Promise<Reply>;
}

/** What the dishwasher would start, now or at `at`, or why it cannot. A string says what went wrong. */
export async function look(device: string, at: number | null = null): Promise<StartLook | string> {
  const res = await fetch('/api/look', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device, at }), signal: AbortSignal.timeout(50_000) }).catch(() => null);
  return !res ? 'WattF antwoordt niet.' : res.ok ? res.json() as Promise<StartLook> : reason(res);
}

/** Starts the program that someone confirmed. null when it was sent, otherwise what went wrong. */
export async function confirmStart(device: string, program: string, at: number | null): Promise<string | null> {
  const res = await fetch('/api/start', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device, program, at }), signal: AbortSignal.timeout(80_000) }).catch(() => null);
  // it may have arrived after all
  return !res ? 'WattF antwoordt niet. Kijk op de vaatwasser of hij gestart is.' : res.ok ? null : reason(res);
}

/** Stops the program, or takes back a start that still waits. null when it was sent, otherwise what went wrong. */
export async function confirmStop(device: string, washing: boolean): Promise<string | null> {
  const res = await fetch('/api/stop', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device, washing }), signal: AbortSignal.timeout(80_000) }).catch(() => null);
  return !res ? 'WattF antwoordt niet. Kijk op de vaatwasser of hij gestopt is.' : res.ok ? null : reason(res);
}

/** Makes the address where a phone may hand in the calendar, or forgets the calendar. Only now the address can be seen. */
export async function linkCalendar(link: boolean): Promise<string | null> {
  const res = await fetch('/api/agenda', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ link }), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(await reason(res));
  const { path } = await res.json() as { path?: string };
  return path ? location.origin + path : null;
}

/** Hands in the days on which the bins are emptied, or forgets them. null when it worked, otherwise what went wrong. */
export async function saveBins(list: string | null): Promise<string | null> {
  const res = await fetch('/api/bins', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ list }), signal: AbortSignal.timeout(10_000) }).catch(() => null);
  return !res ? 'WattF antwoordt niet.' : res.ok ? null : reason(res);
}

/** Keeps or removes a time to leave, or the key for the traffic. null when it worked, otherwise what went wrong. */
export async function saveTrip(wish: { key: string | null } | { remove: number } | { once: { id: number; day: string; at: number | null } } | { save: { id: number | null; name: string; from: string; to: string; via: Point[]; times: Record<string, number> } }): Promise<string | null> {
  const res = await fetch('/api/trips', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(wish), signal: AbortSignal.timeout(30_000) }).catch(() => null);
  return !res ? 'WattF antwoordt niet.' : res.ok ? null : reason(res);
}

/** Addresses that start like `text`. None when WattF does not answer: typing all of it also works. */
/** The road that WattF counts with. A string says why there is none. */
export async function findRoad(wish: { from: string; to: string; via: Point[]; width: number; height: number }, signal: AbortSignal): Promise<RoadMap | string> {
  const res = await fetch('/api/road', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(wish), signal }).catch(() => null);
  return !res ? 'WattF antwoordt niet.' : res.ok ? (await res.json()) as RoadMap : reason(res);
}
export async function suggestPlaces(text: string, signal: AbortSignal): Promise<string[]> {
  const res = await fetch('/api/places', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal }).catch(() => null);
  return res?.ok ? ((await res.json().catch(() => null)) as { names: string[] } | null)?.names ?? [] : [];
}

/** The code that lets another device in. null when WattF does not answer. */
export async function enterCode(): Promise<string | null> {
  const res = await fetch('/api/code', { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  return res?.ok ? ((await res.json()) as { code: string }).code : null;
}

export interface Admitted { id: string; name: string; added: number; /** null: not since WattF keeps track. */ seen: number | null; own: boolean }

/** The devices that may come in, after removing one if asked. null when WattF does not answer. */
export async function admitted(remove?: string): Promise<Admitted[] | null> {
  const res = await fetch('/api/devices', { ...(remove && { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ remove }) }), signal: AbortSignal.timeout(10_000) }).catch(() => null);
  return res?.ok ? ((await res.json()) as Admitted[]) : null;
}

/** Has WattF look for a newer version now. The state tells what it found. */
export const lookForUpdate = () => fetch('/api/update', { method: 'POST', signal: AbortSignal.timeout(30_000) }).catch(() => null);

/** Installs the version that someone saw, made at `at`. null when it has begun, otherwise why not. */
export async function approve(at: number): Promise<string | null> {
  const res = await fetch('/api/update', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ at }), signal: AbortSignal.timeout(30_000) }).catch(() => null);
  return !res ? 'WattF antwoordt niet.' : res.ok ? null : reason(res);
}

const reason = async (res: Response) => ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `WattF gaf status ${res.status}.`;

/** The preview chooses from the weather it carries along. WattF itself fetches the weather of the town in its settings. */
export const places = { names: (): string[] => [], current: () => '', made: (): number | null => null, pick: (name: string) => { void name; } };
