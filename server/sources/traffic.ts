import { z } from 'zod';
import type { Drive, Spot } from '../../shared/trips.ts';

/** A reason that someone can do something about, in words for the screen. */
export class Refused extends Error {}

const PDOK = 'https://api.pdok.nl', TOMTOM = 'https://api.tomtom.com';

const found = z.object({ response: z.object({ docs: z.array(z.object({ type: z.string(), weergavenaam: z.string(), centroide_ll: z.string() })) }) });
const route = z.object({ routes: z.array(z.object({ summary: z.object({ travelTimeInSeconds: z.number().positive(), historicTrafficTravelTimeInSeconds: z.number().positive() }) })).min(1) });

/** About a hundred metres: enough for the road, and TomTom never learns the house. */
const coarse = (n: number) => Math.round(n * 1000) / 1000;

/** Looks up a place at PDOK, of the Dutch government. null when it knows nothing like it. */
export async function findSpot(text: string, base = PDOK): Promise<Spot | null> {
  const query = new URLSearchParams({ q: text, rows: '5', fl: 'weergavenaam,type,centroide_ll', fq: 'type:(adres OR postcode OR weg OR woonplaats)' });
  const res = await fetch(`${base}/bzk/locatieserver/search/v3_1/free?${query}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${new URL(base).host} gaf status ${res.status}`);
  const { docs } = found.parse(await res.json()).response;
  // a street can come before the house number that someone typed
  const best = (/\d/.test(text) && docs.find((d) => d.type === 'adres')) || docs[0], point = /^POINT\(([\d.]+) ([\d.]+)\)$/.exec(best?.centroide_ll ?? '');
  return best && point ? { name: best.type === 'woonplaats' ? best.weergavenaam.split(',')[0]! : best.weergavenaam, lat: coarse(Number(point[2])), lon: coarse(Number(point[1])) } : null;
}

/**
 * How long the road takes by car: for who leaves now with the traffic of this moment, or for a later departure as far as
 * TomTom can tell. The key goes in the address, as TomTom wants, so no error may show that address.
 */
export async function fetchDrive(from: Spot, to: Spot, key: string, now: number, leave?: number, base = TOMTOM): Promise<Drive> {
  const query = new URLSearchParams({ key, traffic: 'true', computeTravelTimeFor: 'all', routeRepresentation: 'summaryOnly', travelMode: 'car', ...(leave && { departAt: `${new Date(leave).toISOString().slice(0, 19)}Z` }) });
  const res = await fetch(`${base}/routing/1/calculateRoute/${from.lat},${from.lon}:${to.lat},${to.lon}/json?${query}`, { signal: AbortSignal.timeout(10_000) });
  if (res.status === 401 || res.status === 403) throw new Refused('TomTom kent deze sleutel niet.');
  if (res.status === 429) throw new Refused('TomTom heeft voor nu genoeg vragen gehad.');
  if (res.status === 400) throw new Refused('TomTom vindt geen route tussen deze plekken.');
  if (!res.ok) throw new Error(`${new URL(base).host} gaf status ${res.status}`);
  const { travelTimeInSeconds: seconds, historicTrafficTravelTimeInSeconds: usual } = route.parse(await res.json()).routes[0]!.summary;
  return { at: now, seconds, usual };
}
