import { join } from 'node:path';
import { z } from 'zod';
import { localDate } from '../shared/time.ts';
import { AFTER, AHEAD, arrivalOn, tripNotice, type Drive, type Spot, type Trip } from '../shared/trips.ts';
import type { SourceStatus, Trips } from '../shared/types.ts';
import { complain } from './complain.ts';
import { fetchDrive, findSpot, Refused, suggestSpots } from './sources/traffic.ts';
import { readJson, writeSafely } from './tokens.ts';

const MINUTE = 60_000, MOST = 6;
/** How often to ask for the traffic. With two people that is far below the free 20,000 a month. */
const EVERY = 5 * MINUTE;
/** Before this the traffic of now says little about the moment of leaving. */
const SOON = 15 * MINUTE;
/** A jam can make the road this much longer, so ask early enough. */
const SLACK = 1.75;
/** Two places everyone knows, to try a key without telling anything. */
const TRY: [Spot, Spot] = [{ name: 'Utrecht', lat: 52.09, lon: 5.12 }, { name: 'Amersfoort', lat: 52.156, lon: 5.388 }];

const spot = z.object({ name: z.string(), lat: z.number(), lon: z.number() });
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
  list: z.array(z.preprocess(perDay, z.object({ id: z.number().int(), name: z.string(), from: spot, to: spot, times: z.record(day, z.number().int()), usual: z.number().positive() }))),
  /** The day on which someone said that they were going, or not going, by trip. */
  gone: z.record(z.string(), z.string())
});

/** What someone fills in. `from` and `to` as they typed it. */
export const tripBody = z.object({
  id: z.number().int().nullable(), name: z.string().trim().min(1).max(14), from: z.string().trim().min(2).max(120), to: z.string().trim().min(2).max(120),
  times: z.record(day, z.number().int().min(180).max(1439)).refine((t) => Object.keys(t).length > 0)
}).strict();

export interface Roads { find(text: string): Promise<Spot | null>; suggest(text: string): Promise<string[]>; drive(from: Spot, to: Spot, key: string, now: number, leave?: number): Promise<Drive> }

/** When someone has to leave to be on time. Addresses, names, hours and the key stay in data/. */
export class TripBox {
  private state: z.infer<typeof file> = { key: null, last: 0, list: [], gone: {} };
  private path: string | null;
  private roads: Roads;
  private drives = new Map<number, Drive>();
  private tried = new Map<number, number>();
  private source: SourceStatus = { id: 'traffic', name: 'Drukte op de weg', ok: true, at: null, detail: 'TomTom, alleen rond het vertrek' };

  /** Without a directory nothing is kept, as in the imagined household. */
  constructor(dir: string | null, roads: Roads = { find: findSpot, suggest: suggestSpots, drive: fetchDrive }) {
    this.path = dir && join(dir, 'vertrek.json');
    this.roads = roads;
    const saved = file.safeParse(this.path ? readJson(this.path) : undefined);
    if (saved.success) this.state = saved.data;
  }

  /** Tries the key first. A string says why nothing changed. */
  async link(key: string, now: number): Promise<string | null> {
    return this.attempt(async () => {
      await this.roads.drive(...TRY, key, now);
      this.keep({ ...this.state, key });
    });
  }

  /** What someone may mean while typing an address. Without an answer they can still type all of it. */
  async suggest(text: string): Promise<string[]> {
    if (!this.state.key) return [];
    try { return await this.roads.suggest(text); } catch (e) { complain('Adressen zoeken lukt niet', e); return []; }
  }

  /** Forgets everything, also the addresses. */
  forget() { this.drives.clear(); this.keep({ key: null, last: this.state.last, list: [], gone: {} }); }

  /** Adds a trip or replaces one. A string says why nothing changed. */
  async save({ id, from, to, ...rest }: z.infer<typeof tripBody>, now: number): Promise<string | null> {
    const { key, list } = this.state, old = list.find((t) => t.id === id);
    if (!key) return 'Vul eerst de sleutel van TomTom in.';
    if (id != null && !old) return 'Dit vertrek bestaat niet meer.';
    if (!old && list.length >= MOST) return `Er passen hooguit ${MOST} vertrektijden in.`;
    return this.attempt(async () => {
      const [a, b] = await Promise.all([[from, old?.from], [to, old?.to]].map(async ([typed, known]) => {
        // what WattF showed itself needs no new search
        if (typeof known === 'object' && known.name === typed) return known;
        const place = await this.roads.find(typed as string);
        if (!place) throw new Refused(`WattF vindt "${typed as string}" niet. Probeer straat, huisnummer en plaats.`);
        return place;
      })) as [Spot, Spot];
      const drive = await this.roads.drive(a, b, key, now), made = { ...rest, from: a, to: b, usual: drive.usual };
      // someone else may have changed the list while the road was looked up
      const { list: current, last, gone } = this.state, next = id ?? last + 1;
      this.drives.set(next, drive);
      this.tried.delete(next);
      this.keep({ ...this.state, last: Math.max(last, next), list: old ? current.map((t) => (t.id === id ? { ...made, id } : t)) : [...current, { ...made, id: next }], gone: Object.fromEntries(Object.entries(gone).filter(([k]) => k !== String(next))) });
    });
  }

  remove(id: number) { this.drives.delete(id); this.keep({ ...this.state, list: this.state.list.filter((t) => t.id !== id) }); }

  /** Someone is going, or stays at home today. */
  leave(id: number, now: number) { if (this.state.list.some((t) => t.id === id)) this.keep({ ...this.state, gone: { ...this.state.gone, [id]: localDate(now) } }); }

  /** Asks for the traffic, only for who has to leave soon. */
  async tick(now: number): Promise<void> {
    const { key } = this.state;
    if (!key) return;
    await Promise.all(this.waiting(now).map(async (trip) => {
      const arrive = arrivalOn(trip, now), last = this.tried.get(trip.id);
      if (arrive == null || now < arrive - trip.usual * SLACK * 1000 - AHEAD || now > arrive + AFTER || (last != null && now - last < EVERY)) return;
      this.tried.set(trip.id, now);
      try {
        const drive = await this.roads.drive(trip.from, trip.to, key, now), leave = arrive - drive.seconds * 1000;
        // the rush hour may still have to begin: what it mostly takes at that moment, plus the delay there is already
        const later = leave - now > SOON ? await this.roads.drive(trip.from, trip.to, key, now, leave) : null;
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
    return { key: !!this.state.key, list: this.state.list.map((t) => ({ ...t, from: t.from.name, to: t.to.name })), notices };
  }

  /** null as long as nobody uses it. */
  get traffic(): SourceStatus | null { return this.state.key && this.state.list.length ? this.source : null; }

  private waiting(now: number): Trip[] { const today = localDate(now); return this.state.list.filter((t) => arrivalOn(t, now) != null && this.state.gone[t.id] !== today); }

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
