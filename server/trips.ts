import { join } from 'node:path';
import { z } from 'zod';
import { fit, inOrder, MOST_VIA, shows, thin, toPixel, type Picture, type Point, type RoadMap, type View } from '../shared/map.ts';
import { localDate } from '../shared/time.ts';
import { AFTER, AHEAD, arrivalOn, nextTime, tripNotice, weekday, type Drive, type Spot, type Trip } from '../shared/trips.ts';
import type { SourceStatus, Trips } from '../shared/types.ts';
import { complain } from './complain.ts';
import { fetchPicture } from './sources/map.ts';
import { fetchDrive, fetchRoad, findSpot, Refused, suggestSpots, type Road } from './sources/traffic.ts';
import { readJson, writeSafely } from './tokens.ts';

const MINUTE = 60_000, MOST = 6;
/** While someone fills in a trip, the fastest road need not be asked for again. */
const SAME = 10 * MINUTE;
/** How often to ask for the traffic. With two people that is far below the free 20,000 a month. */
const EVERY = 5 * MINUTE;
/** Before this the traffic of now says little about the moment of leaving. */
const SOON = 15 * MINUTE;
/** A jam can make the road this much longer, so ask early enough. */
const SLACK = 1.75;
/** Two places everyone knows, to try a key without telling anything. */
const TRY: [Spot, Spot] = [{ name: 'Utrecht', lat: 52.09, lon: 5.12 }, { name: 'Amersfoort', lat: 52.156, lon: 5.388 }];

const spot = z.object({ name: z.string(), lat: z.number(), lon: z.number() });
const via = z.array(z.object({ lat: z.number().min(-85).max(85), lon: z.number().min(-180).max(180) })).max(MOST_VIA);
const date = z.string().regex(/^\d{4}-\d\d-\d\d$/);
/** Minutes after midnight. */
const arrive = z.number().int().min(180).max(1439);
const day = z.string().regex(/^[1-7]$/);
/** The first version held one time for all days. */
const perDay = (t: unknown) => {
  const old = z.object({ days: z.array(z.number()), arrive: z.number() }).loose().safeParse(t);
  if (!old.success) return t;
  const { days, arrive, ...rest } = old.data;
  return { ...rest, times: Object.fromEntries(days.map((d) => [d, arrive])) };
};
const file = z.object({
  key: z.string().nullable(), last: z.number().int(),
  list: z.array(z.preprocess(perDay, z.object({ id: z.number().int(), name: z.string(), from: spot, to: spot, via: via.default([]), times: z.record(day, z.number().int()), usual: z.number().positive(), once: z.object({ day: date, at: z.number().int() }).nullable().default(null) }))),
  /** The day on which someone said that they were going, or not going, by trip. */
  gone: z.record(z.string(), z.string())
});

const typed = z.string().trim().min(2).max(120);
/** What someone fills in. `from` and `to` as they typed it. */
export const tripBody = z.object({
  id: z.number().int().nullable(), name: z.string().trim().min(1).max(14), from: typed, to: typed, via: via.default([]),
  times: z.record(day, arrive).refine((t) => Object.keys(t).length > 0)
}).strict();
/** Another time for the next time only. `at` null brings back the usual one. */
export const onceBody = z.object({ id: z.number().int(), day: date, at: arrive.nullable() }).strict();
/** What a map has to show, and how big. */
export const roadBody = z.object({ from: typed, to: typed, via, width: z.number().int().min(240).max(1200), height: z.number().int().min(200).max(600) }).strict();

export interface Roads { find(text: string): Promise<Spot | null>; suggest(text: string): Promise<string[]>; drive(from: Spot, to: Spot, via: Point[], key: string, now: number, leave?: number): Promise<Drive>; road(from: Spot, to: Spot, via: Point[], key: string): Promise<Road>; picture(view: View): Promise<Picture> }

/** When someone has to leave to be on time. Addresses, names, hours and the key stay in data/. */
export class TripBox {
  private state: z.infer<typeof file> = { key: null, last: 0, list: [], gone: {} };
  private path: string | null;
  private roads: Roads;
  private drives = new Map<number, Drive>();
  private tried = new Map<number, number>();
  /** The places that were looked up, by what was typed, and the last fastest road. */
  private places = new Map<string, Spot>();
  private fastest: { of: string; at: number; road: Road } | null = null;
  private source: SourceStatus = { id: 'traffic', name: 'Drukte op de weg', ok: true, at: null, detail: 'TomTom, alleen rond het vertrek' };

  /** Without a directory nothing is kept, as in the imagined household. */
  constructor(dir: string | null, roads: Roads = { find: findSpot, suggest: suggestSpots, drive: fetchDrive, road: fetchRoad, picture: fetchPicture }) {
    this.path = dir && join(dir, 'vertrek.json');
    this.roads = roads;
    const saved = file.safeParse(this.path ? readJson(this.path) : undefined);
    if (saved.success) this.state = saved.data;
  }

  /** Tries the key first. A string says why nothing changed. */
  async link(key: string, now: number): Promise<string | null> {
    return this.attempt(async () => {
      await this.roads.drive(...TRY, [], key, now);
      this.keep({ ...this.state, key });
    });
  }

  /** What someone may mean while typing an address. Without an answer they can still type all of it. */
  async suggest(text: string): Promise<string[]> {
    if (!this.state.key) return [];
    try { return await this.roads.suggest(text); } catch (e) { complain('Adressen zoeken lukt niet', e); return []; }
  }

  /** Forgets everything, also the addresses. */
  forget() { this.drives.clear(); this.places.clear(); this.fastest = null; this.keep({ key: null, last: this.state.last, list: [], gone: {} }); }

  /** Adds a trip or replaces one. A string says why nothing changed. */
  async save({ id, from, to, via, ...rest }: z.infer<typeof tripBody>, now: number): Promise<string | null> {
    const { key, list } = this.state, old = list.find((t) => t.id === id);
    if (!key) return 'Vul eerst de sleutel van TomTom in.';
    if (id != null && !old) return 'Dit vertrek bestaat niet meer.';
    if (!old && list.length >= MOST) return `Er passen hooguit ${MOST} vertrektijden in.`;
    return this.attempt(async () => {
      const [a, b] = await Promise.all([this.place(from), this.place(to)]), way = inOrder(a, b, via);
      const drive = await this.roads.drive(a, b, way, key, now), made = { ...rest, from: a, to: b, via: way, once: null, usual: drive.usual };
      // someone else may have changed the list while the road was looked up
      const { list: current, last, gone } = this.state, next = id ?? last + 1;
      this.drives.set(next, drive);
      this.tried.delete(next);
      this.keep({ ...this.state, last: Math.max(last, next), list: old ? current.map((t) => (t.id === id ? { ...made, id } : t)) : [...current, { ...made, id: next }], gone: Object.fromEntries(Object.entries(gone).filter(([k]) => k !== String(next))) });
    });
  }

  /** The road that WattF counts with, on a map. A string says why there is none. */
  async road({ from, to, via, width, height }: z.infer<typeof roadBody>, now: number): Promise<RoadMap | string> {
    const { key } = this.state;
    if (!key) return 'Vul eerst de sleutel van TomTom in.';
    let made: RoadMap | null = null;
    const problem = await this.attempt(async () => {
      const [a, b] = await Promise.all([this.place(from), this.place(to)]), of = [a.lat, a.lon, b.lat, b.lon].join();
      if (this.fastest?.of !== of || now - this.fastest.at > SAME) this.fastest = { of, at: now, road: await this.roads.road(a, b, [], key) };
      const fast = this.fastest.road, own = via.length ? await this.roads.road(a, b, inOrder(a, b, via), key) : null;
      // the map stays still while someone chooses points on it, as long as everything is on it
      const close = fit([a, b, ...fast.points], width, height), extra = [...via, ...own?.points ?? []], view = shows(close, extra) ? close : fit([a, b, ...fast.points, ...extra], width, height);
      const picture = await this.roads.picture(view).catch((e: unknown) => { complain('De kaart ophalen lukt niet', e); return null; });
      const draw = (road: Road) => ({ line: thin(road.points.flatMap((p) => toPixel(p, view))), seconds: road.usual });
      made = { view, fast: draw(fast), own: own && draw(own), picture };
    });
    return problem ?? made!;
  }

  remove(id: number) { this.drives.delete(id); this.keep({ ...this.state, list: this.state.list.filter((t) => t.id !== id) }); }

  /** Someone is going, or stays at home today. */
  leave(id: number, now: number) { if (this.state.list.some((t) => t.id === id)) this.keep({ ...this.state, gone: { ...this.state.gone, [id]: localDate(now) } }); }

  /** Another time for the next time that someone goes. A string says why nothing changed. */
  once({ id, day, at }: z.infer<typeof onceBody>, now: number): string | null {
    const trip = this.state.list.find((t) => t.id === id);
    if (!trip) return 'Dit vertrek bestaat niet meer.';
    // the screen may still show a day that has passed
    if (nextTime(trip, now, this.state.gone[id])?.day !== day) return 'Deze dag is voorbij. Kies opnieuw.';
    const once = at == null || at === trip.times[weekday(day)] ? null : { day, at };
    if (once && arrivalOn({ ...trip, once }, Date.parse(`${day}T12:00:00Z`))! <= now) return 'Deze tijd is al voorbij.';
    this.tried.delete(id);
    this.keep({ ...this.state, list: this.state.list.map((t) => (t.id === id ? { ...t, once } : t)) });
    return null;
  }

  /** Asks for the traffic, only for who has to leave soon. */
  async tick(now: number): Promise<void> {
    const { key } = this.state;
    if (!key) return;
    await Promise.all(this.waiting(now).map(async (trip) => {
      const arrive = arrivalOn(trip, now), last = this.tried.get(trip.id);
      if (arrive == null || now < arrive - trip.usual * SLACK * 1000 - AHEAD || now > arrive + AFTER || (last != null && now - last < EVERY)) return;
      this.tried.set(trip.id, now);
      try {
        const drive = await this.roads.drive(trip.from, trip.to, trip.via, key, now), leave = arrive - drive.seconds * 1000;
        // the rush hour may still have to begin: what it mostly takes at that moment, plus the delay there is already
        const later = leave - now > SOON ? await this.roads.drive(trip.from, trip.to, trip.via, key, now, leave) : null;
        this.drives.set(trip.id, later ? { at: now, usual: later.usual, seconds: Math.max(later.seconds, later.usual + Math.max(0, drive.seconds - drive.usual)) } : drive);
        this.source = { ...this.source, ok: true, at: now, detail: 'TomTom, alleen rond het vertrek' };
      } catch (e) {
        this.source = { ...this.source, ok: false, detail: e instanceof Refused ? e.message : 'TomTom antwoordt niet' };
        complain('Drukte op de weg ophalen lukt niet', e);
      }
    }));
  }

  status(now: number): Trips {
    const notices = this.waiting(now).flatMap((t) => tripNotice(t, this.drives.get(t.id) ?? null, now) ?? []).sort((a, b) => a.leave - b.leave);
    return { key: !!this.state.key, list: this.state.list.map(({ once, ...t }) => ({ ...t, from: t.from.name, to: t.to.name, next: nextTime({ ...t, once }, now, this.state.gone[t.id]) })), notices };
  }

  /** null as long as nobody uses it. */
  get traffic(): SourceStatus | null { return this.state.key && this.state.list.length ? this.source : null; }

  private waiting(now: number): Trip[] { const today = localDate(now); return this.state.list.filter((t) => arrivalOn(t, now) != null && this.state.gone[t.id] !== today); }

  /** Where a typed address is. What WattF found before needs no new search. */
  private async place(typed: string): Promise<Spot> {
    const known = this.places.get(typed) ?? this.state.list.flatMap((t) => [t.from, t.to]).find((s) => s.name === typed);
    if (known) return known;
    const place = await this.roads.find(typed);
    if (!place) throw new Refused(`WattF vindt "${typed}" niet. Probeer straat, huisnummer en plaats.`);
    if (this.places.size >= 20) this.places.clear();
    this.places.set(typed, place);
    return place;
  }

  private async attempt(work: () => Promise<void>): Promise<string | null> {
    try { await work(); return null; } catch (e) {
      if (e instanceof Refused) return e.message;
      complain('Een route opzoeken lukt niet', e);
      return 'De route opzoeken lukt nu niet. Probeer het straks nog eens.';
    }
  }

  private keep(next: z.infer<typeof file>) {
    if (this.path) writeSafely(this.path, JSON.stringify(next));
    this.state = next;
  }
}
