import { z } from 'zod';
import type { Point } from '../../shared/map.ts';
import type { Drive, Spot } from '../../shared/trips.ts';

/** A reason that someone can do something about, in words for the screen. */
export class Refused extends Error {}

const PDOK = 'https://api.pdok.nl', TOMTOM = 'https://api.tomtom.com';

const found = z.object({ response: z.object({ docs: z.array(z.object({
  type: z.string(), weergavenaam: z.string(), centroide_ll: z.string(), straatnaam: z.string().optional(), straatnaam_verkort: z.string().optional(), huis_nlt: z.string().optional(),
  postcode: z.string().optional(), woonplaatsnaam: z.string().optional(), gemeentenaam: z.string().optional(), provincienaam: z.string().optional()
})) }) });
type Place = z.infer<typeof found>['response']['docs'][number];
const route = z.object({ routes: z.array(z.object({ summary: z.object({ travelTimeInSeconds: z.number().positive(), historicTrafficTravelTimeInSeconds: z.number().positive() }), legs: z.array(z.object({ points: z.array(z.object({ latitude: z.number(), longitude: z.number() })).optional() })).optional() })).min(1) });
/** The road of someone goes through a circle of so many metres around each point that they chose on the map. */
const PASS = 60;

/** About a hundred metres: enough for the road, and TomTom never learns the house. */
const coarse = (n: number) => Math.round(n * 1000) / 1000;

/** Only the letters and digits, so that capitals, accents, dots and spaces make no difference. */
const plain = (text: string) => text.normalize('NFD').toLowerCase().replace(/str\./g, 'straat').replace(/[^a-z0-9]/g, '');
/** What people call a town that has a longer name on paper. */
const TOWNS: Record<string, string> = { sgravenhage: 'denhaag', shertogenbosch: 'denbosch' };
const NUMBER = /^\d+[a-z]?\d*$/;
const without = (text: string, part: string) => { const at = text.lastIndexOf(part); return at < 0 ? null : text.slice(0, at) + text.slice(at + part.length); };
const names = (...all: (string | undefined)[]) => [...new Set(all.flatMap((n) => (n ? [plain(n), plain(n.replace(/\(.*\)| [A-Z]{1,3}$/, ''))] : [])).filter(Boolean))];

const called = (...all: (string | undefined)[]) => names(...all).flatMap((t) => (TOWNS[t] ? [t, TOWNS[t]] : [t]));

/**
 * What stays of the typed text after taking away the street, the postcode and the town of a place, in every way that
 * works. Only a house number may stay: PDOK also answers with streets that merely look like the one that was typed.
 */
function leftovers(typed: string, place: Place): string[] {
  const towns = called(place.woonplaatsnaam, place.gemeentenaam), streets = names(place.straatnaam, place.straatnaam_verkort), code = plain(place.postcode ?? '');
  /** With or without each part. */
  const take = (texts: string[], parts: string[]) => [...texts, ...texts.flatMap((t) => parts.flatMap((p) => without(t, p) ?? []))];
  const must = (texts: string[], parts: string[]) => texts.flatMap((t) => parts.flatMap((p) => without(t, p) ?? []));
  const loose = (texts: string[]) => take(take(texts, names(place.provincienaam)), towns);
  if (place.type === 'woonplaats') return take(must([typed], towns), names(place.provincienaam, place.gemeentenaam));
  // both orders, because the name of a street can be a part of the name of its town
  const named = [...loose(must([typed], streets)), ...must(loose([typed]), streets)];
  return code ? [...take(named, [code]), ...loose(must([typed], [code]))] : named;
}

const hints = z.object({ response: z.object({ docs: z.array(z.object({ weergavenaam: z.string() })) }) });
/** Addresses, streets and towns that start like what someone is typing. */
export async function suggestSpots(text: string, base = PDOK): Promise<string[]> {
  const query = new URLSearchParams({ q: text, rows: '5', fl: 'weergavenaam', fq: 'type:(adres OR weg OR woonplaats)' });
  const res = await fetch(`${base}/bzk/locatieserver/search/v3_1/suggest?${query}`, { signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new Error(`${new URL(base).host} gaf status ${res.status}`);
  return [...new Set(hints.parse(await res.json()).response.docs.map((d) => d.weergavenaam))];
}

/** Looks up a place at PDOK, of the Dutch government. null when it knows nothing like it. Never picks another street than the one that was typed. */
export async function findSpot(text: string, base = PDOK): Promise<Spot | null> {
  const query = new URLSearchParams({ q: text, rows: '30', fl: 'weergavenaam,type,centroide_ll,straatnaam,straatnaam_verkort,huis_nlt,postcode,woonplaatsnaam,gemeentenaam,provincienaam', fq: 'type:(adres OR postcode OR weg OR woonplaats)' });
  const res = await fetch(`${base}/bzk/locatieserver/search/v3_1/free?${query}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${new URL(base).host} gaf status ${res.status}`);
  const { docs } = found.parse(await res.json()).response, typed = plain(text.replace(/[\s,]+nederland\s*$/i, ''));
  if (!docs.length) return null;
  const left = docs.map((d) => ({ d, rest: leftovers(typed, d) })), of = (type: string, fits: (rest: string, d: Place) => boolean) => left.filter(({ d, rest }) => d.type === type && rest.some((r) => fits(r, d))).map(({ d }) => d);
  const empty = (rest: string) => !rest;
  const ways = [
    // picked from the list while typing
    docs.filter((d) => d.weergavenaam === text),
    of('adres', (rest, d) => !!rest && rest === plain(d.huis_nlt ?? '')), of('woonplaats', empty), of('weg', empty), of('postcode', empty),
    // the right street, where PDOK does not know the number
    of('weg', (rest) => NUMBER.test(rest)), of('postcode', (rest) => NUMBER.test(rest))
  ];
  const all = ways.find((w) => w.length) ?? [], inTown = all.filter((d) => called(d.woonplaatsnaam).some((t) => typed.includes(t)));
  // a town comes before another place in the municipality of the same name
  const fit = inTown.length ? inTown : all, town = (d: Place) => `${d.woonplaatsnaam ?? ''} ${d.type === 'woonplaats' ? d.gemeentenaam ?? '' : ''}`;
  const some = (places: Place[]) => [...new Set(places.map((d) => d.weergavenaam))].slice(0, 3).join(' of ');
  if (!fit.length) throw new Refused(`WattF vindt "${text}" niet precies. Bedoel je ${some(docs)}?`);
  if (new Set(fit.map(town)).size > 1) throw new Refused(`"${text}" bestaat in meer plaatsen. Zet de plaats erbij, zoals ${some(fit)}.`);
  const best = fit[0]!, point = /^POINT\(([\d.]+) ([\d.]+)\)$/.exec(best.centroide_ll);
  return point ? { name: best.type === 'woonplaats' ? best.weergavenaam.split(',')[0]! : best.weergavenaam, lat: coarse(Number(point[2])), lon: coarse(Number(point[1])) } : null;
}

/**
 * How long the road takes by car: for who leaves now with the traffic of this moment, or for a later departure as far as
 * TomTom can tell. The key goes in the address, as TomTom wants, so no error may show that address.
 */
export async function fetchDrive(from: Spot, to: Spot, via: Point[], key: string, now: number, leave?: number, base = TOMTOM): Promise<Drive> {
  const { travelTimeInSeconds: seconds, historicTrafficTravelTimeInSeconds: usual } = (await ask(from, to, via, { key, routeRepresentation: 'summaryOnly', ...(leave && { departAt: `${new Date(leave).toISOString().slice(0, 19)}Z` }) }, base)).summary;
  return { at: now, seconds, usual };
}

/** The road itself, to draw on a map. */
export async function fetchRoad(from: Spot, to: Spot, via: Point[], key: string, base = TOMTOM): Promise<Road> {
  const { summary, legs } = await ask(from, to, via, { key, routeRepresentation: 'polyline' }, base);
  return { usual: summary.historicTrafficTravelTimeInSeconds, points: (legs ?? []).flatMap((l) => l.points ?? []).map(({ latitude: lat, longitude: lon }) => ({ lat, lon })) };
}
export interface Road { usual: number; points: Point[] }

async function ask(from: Spot, to: Spot, via: Point[], more: Record<string, string>, base: string) {
  const query = new URLSearchParams({ traffic: 'true', computeTravelTimeFor: 'all', travelMode: 'car', ...more });
  const stops = [`${from.lat},${from.lon}`, ...via.map((p) => `circle(${p.lat},${p.lon},${PASS})`), `${to.lat},${to.lon}`].join(':');
  const res = await fetch(`${base}/routing/1/calculateRoute/${stops}/json?${query}`, { signal: AbortSignal.timeout(10_000) });
  if (res.status === 401 || res.status === 403) throw new Refused('TomTom kent deze sleutel niet.');
  if (res.status === 429) throw new Refused('TomTom heeft voor nu genoeg vragen gehad.');
  if (res.status === 400) throw new Refused(via.length ? 'TomTom vindt geen route langs deze punten.' : 'TomTom vindt geen route tussen deze plekken.');
  if (!res.ok) throw new Error(`${new URL(base).host} gaf status ${res.status}`);
  return route.parse(await res.json()).routes[0]!;
}
