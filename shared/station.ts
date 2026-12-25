import { json2satrec, propagate, gstime, eciToEcf, ecfToLookAngles, sunPos, jday, type OMMJsonObject } from 'satellite.js';
import { Body, Equator, Horizon, Observer } from 'astronomy-engine';
import { clock } from './format.ts';
import type { Place } from './places.ts';
import { HOUR, localDate, localHour, startOfDay } from './time.ts';

/** The orbit of the space station at one moment, as CelesTrak gives it. From that its place can be reckoned out for about two weeks. */
export type Orbit = Record<(typeof ORBIT)[number], number> & { EPOCH: string };
export const ORBIT = ['MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION', 'RA_OF_ASC_NODE', 'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'BSTAR', 'MEAN_MOTION_DOT', 'MEAN_MOTION_DDOT'] as const;
/** What the server sends to the screen. */
export interface Station { orbit: Orbit; /** The town in the settings, or the middle of the country. */ place: Place; /** Made up, for a preview without a server. */ example?: boolean }

export interface Where { /** From the middle of the earth in kilometres, along the axes of the sky of that day, and how it moves. */ at: Point; to: Point; /** Above the ground. */ high: number; /** 1 in full sunlight, 0 in the shadow of the earth. */ lit: number }
interface Point { x: number; y: number; z: number }
export interface Seen { /** In degrees; north is 0 and east is 90. */ azimuth: number; altitude: number }
/** One time that you can see it come over. */
export interface Pass { start: number; end: number; from: Seen; to: Seen; top: Seen; /** It does not reach the horizon, but fades away in the shadow of the earth. */ fades: boolean }

const DEGREE = 180 / Math.PI, STEP = 5_000, DAY = 24 * HOUR;
/** An orbit older than this says too little about where it is now: the station is pushed up regularly. */
export const STALE = 14 * DAY;
export const epochOf = (o: Orbit) => Date.parse(o.EPOCH.replace(/Z?$/, 'Z'));
export const usable = (o: Orbit, ms: number) => Math.abs(ms - epochOf(o)) < STALE;

export function followed(orbit: Orbit) {
  const path = json2satrec({ OBJECT_NAME: 'ISS (ZARYA)', OBJECT_ID: '1998-067A', EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: 'U', NORAD_CAT_ID: 25544, ELEMENT_SET_NO: 999, REV_AT_EPOCH: 0, ...orbit } as OMMJsonObject);
  function at(ms: number): Where | null {
    const time = new Date(ms), p = propagate(path, time);
    if (!p?.position) return null;
    const { position, velocity } = p;
    return { at: position, to: velocity, high: Math.hypot(position.x, position.y, position.z) - 6371, lit: sunlight(position, sunOf(time)) };
  }
  /** Where to look for it from a town. */
  function from({ lat, lon }: Place, ms: number): (Seen & { lit: number }) | null {
    const w = at(ms);
    if (!w) return null;
    const { azimuth, elevation } = ecfToLookAngles({ latitude: lat / DEGREE, longitude: lon / DEGREE, height: 0 }, eciToEcf(w.at, gstime(new Date(ms))));
    return { azimuth: azimuth * DEGREE, altitude: elevation * DEGREE, lit: w.lit };
  }
  /** Bright enough to notice: high enough, still in the sun itself, and dark enough where you are. */
  function seen(place: Place, ms: number) {
    const s = from(place, ms);
    return s && s.altitude > 10 && s.lit > 0.5 && dark(place, ms) ? s : null;
  }
  /** The times that you can see it in the coming days. */
  function passes(place: Place, since: number, days = 6): Pass[] {
    const found: Pass[] = [], last = Math.min(since + days * DAY, epochOf(orbit) + STALE);
    for (let ms = since; ms < last;) {
      const rough = from(place, ms);
      if (!rough) break;
      // it takes minutes to come up from this low
      if (rough.altitude < -20) { ms += 120_000; continue; }
      const first = seen(place, ms);
      if (!first) { ms += rough.altitude < -3 ? 30_000 : STEP; continue; }
      let end = ms, to: Seen = first, top: Seen = first;
      for (let next = seen(place, end + STEP); next; next = seen(place, end + STEP)) { end += STEP; to = next; if (next.altitude > top.altitude) top = next; }
      // a glimpse is not worth going outside for
      if (end - ms >= 60_000 && top.altitude >= 15) found.push({ start: ms, end, from: first, to, top, fades: to.altitude > 13 });
      ms = end + 10 * 60_000;
    }
    return found;
  }
  return { at, from, seen, passes };
}
export type Followed = ReturnType<typeof followed>;

const sunOf = (time: Date): Point => { const [x, y, z] = sunPos(jday(time)).rsun as [number, number, number]; return { x, y, z }; };

/** The sun is so far away that the shadow of the earth is a tube at this height. At its edge the light fades over some forty kilometres. */
export function sunlight({ x, y, z }: Point, sun: Point): number {
  const far = Math.hypot(sun.x, sun.y, sun.z), along = (x * sun.x + y * sun.y + z * sun.z) / far, aside = Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along));
  return along > 0 ? 1 : Math.min(1, Math.max(0, (aside - 6358) / 40));
}

function dark({ lat, lon }: Place, ms: number) {
  const here = new Observer(lat, lon, 0), at = new Date(ms), { ra, dec } = Equator(Body.Sun, at, here, true, true);
  return Horizon(at, here, ra, dec).altitude < -5;
}

const WINDS = ['noorden', 'noordoosten', 'oosten', 'zuidoosten', 'zuiden', 'zuidwesten', 'westen', 'noordwesten'];
const wind = ({ azimuth }: Seen) => WINDS[Math.round(azimuth / 45) % 8]!;
const high = ({ altitude }: Seen) => (altitude > 75 ? 'recht boven je' : altitude > 45 ? 'hoog in het' : altitude > 25 ? 'halfhoog in het' : 'laag in het');

/** When, in words. A night belongs to the evening on which it starts. */
export function dayOf(ms: number, now: number): string {
  const days = Math.round((startOfDay(ms) - startOfDay(now)) / DAY), hour = localHour(ms), time = clock(ms), night = hour < 6;
  if (days === 0) return `${night ? 'vannacht' : hour < 12 ? 'vanochtend' : 'vanavond'} om ${time}`;
  if (days === 1) return `${night ? (localHour(now) < 6 ? 'komende nacht' : 'vannacht') : hour < 12 ? 'morgenochtend' : 'morgenavond'} om ${time}`;
  return `${new Date(`${localDate(ms)}T12:00Z`).toLocaleDateString('nl-NL', { weekday: 'long', timeZone: 'UTC' })} om ${time}`;
}
/** Where to stand and what to look for. */
export function tellPass(p: Pass, now: number): string {
  const minutes = Math.max(1, Math.round((p.end - p.start) / 60_000)), top = `${high(p.top)}${p.top.altitude > 75 ? '' : ` ${wind(p.top)}`}`;
  const goes = `${p.fades ? 'dooft uit' : 'verdwijnt'} ${p.fades && p.to.altitude > 75 ? 'recht boven je' : `in het ${wind(p.to)}`}`;
  return now >= p.start && now <= p.end ? `Hij komt nu over. Kijk ${top}: een felle stip die niet knippert, tot ${clock(p.end)}.`
    : `Kijk ${dayOf(p.start, now)} naar het ${wind(p.from)}. Een felle stip die niet knippert is ${minutes === 1 ? 'een minuut' : `${minutes} minuten`} te zien, op zijn hoogst ${top}, en ${goes}.`;
}
