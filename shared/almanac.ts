import { AngleBetween, ApsisKind, Body, Equator, GeoVector, Horizon, Illumination, NextLunarEclipse, SearchAltitude, SearchLocalSolarEclipse, SearchLunarEclipse, SearchMaxElongation, SearchMoonPhase, SearchPlanetApsis, SearchRelativeLongitude, Seasons, type Vector } from 'astronomy-engine';
import { clock } from './format.ts';
import { HERE, type Name } from './heavens.ts';
import { peakOf, showerNight, SHOWERS, type Shower } from './showers.ts';
import { HOUR, localDate } from './time.ts';

export type Kind = 'shower' | 'lunar' | 'solar' | 'full' | 'meeting' | 'opposition' | 'elongation' | 'season' | 'apsis';
/** Something in the sky that comes back often, with the moment at which it can be seen best from here. */
export interface Happening {
  id: string;
  kind: Kind;
  name: string;
  /** When it is at its best for whoever stands here. */
  at: number;
  /** When it really happens: the peak, the full moon. Also when that is by day. */
  peak: number;
  /** At what time to look, without the day. */
  when: string;
  text: string;
  about: Name[];
  /** Worth getting up for. */
  big: boolean;
  /** For an eclipse: the part that is covered, from 0 to 1. */
  covered?: number;
  shower?: Shower;
  /** Seen in the evening, after the sun. */
  evening?: boolean;
  /** Which of the four, or whether the sun is near. */
  turn?: 'spring' | 'summer' | 'autumn' | 'winter' | 'near' | 'far';
  /** In degrees: how far apart two of them seem to be. */
  apart?: number;
}

const DAY = 24 * HOUR, KM = 149_597_870.7;
const PLANETS: [Name, Body][] = [['Venus', Body.Venus], ['Jupiter', Body.Jupiter], ['Mars', Body.Mars], ['Saturnus', Body.Saturn], ['Mercurius', Body.Mercury]];
export const bodyOf = (name: Name): Body => (name === 'Zon' ? Body.Sun : name === 'Maan' ? Body.Moon : PLANETS.find(([n]) => n === name)![1]);
const altitude = (body: Body, ms: number) => { const t = new Date(ms), { ra, dec } = Equator(body, t, HERE, true, true); return Horizon(t, HERE, ra, dec, 'normal').altitude; };
const distance = (body: Body, ms: number) => { const { x, y, z } = GeoVector(body, new Date(ms), true); return Math.hypot(x, y, z) * KM; };
const sunAt = (degrees: number, way: 1 | -1, from: number) => SearchAltitude(Body.Sun, HERE, way, new Date(from), 1, degrees)?.date.getTime() ?? null;
const half = (ms: number) => Math.round(ms / (HOUR / 2)) * (HOUR / 2);
const nl = (n: number, digits = 1) => n.toLocaleString('nl-NL', { maximumFractionDigits: digits });
export const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} en ${names.at(-1)}`);
/** The noon at which the night of this moment began. */
const noonBefore = (ms: number) => { const noon = Math.floor(ms / DAY) * DAY + 11 * HOUR; return noon > ms ? noon - DAY : noon; };

function showers(from: number, to: number): Happening[] {
  return SHOWERS.flatMap((shower) => {
    const found: Happening[] = [];
    for (let year = new Date(from).getUTCFullYear() - 1; year <= new Date(to).getUTCFullYear() + 1; year++) {
      const peak = peakOf(shower, Date.UTC(year, 6, 1)), start = noonBefore(peak) - 3 * DAY;
      if (peak < from - 6 * DAY || peak > to + 6 * DAY) continue;
      const night = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => showerNight(shower, start + d * DAY, HERE, peak) ?? []).sort((a, b) => b.rate - a.rate)[0];
      if (!night || night.rate < 5) continue;
      const rate = Math.round(night.rate / 5) * 5;
      found.push({
        id: `${shower.id}-${localDate(night.to)}`, kind: 'shower', name: `Vallende sterren: ${shower.name}`, at: (night.from + night.to) / 2, peak, when: `${clock(night.from)} tot ${clock(night.to)}`, about: [], big: night.rate >= 45, shower,
        text: `Onder een perfecte hemel tot ongeveer ${rate} per uur, in het echt minder.${night.moonlit ? ' De maan schijnt erdoorheen.' : ''}`
      });
    }
    return found;
  });
}

function lunar(from: number, to: number): Happening[] {
  const found: Happening[] = [];
  for (let e = SearchLunarEclipse(new Date(from - DAY)); e.peak.date.getTime() < to; e = NextLunarEclipse(e.peak)) {
    const peak = e.peak.date.getTime(), half_ = (e.sd_partial || e.sd_penum) * 60_000;
    // the moment nearest to the middle at which the moon is up here
    const seen = Array.from({ length: 25 }, (_, i) => peak + ((i - 12) / 12) * half_).filter((t) => altitude(Body.Moon, t) > 2 && altitude(Body.Sun, t) < 0).sort((a, b) => Math.abs(a - peak) - Math.abs(b - peak));
    const { depth } = shadowOn(peak);
    // the outer shadow is so thin that you only see it when the moon is almost all the way in
    if (!seen.length || (!e.sd_partial && depth < 0.8)) continue;
    const at = seen[0]!, last = Math.max(...seen), first = Math.min(...seen);
    found.push({
      id: `maansverduistering-${localDate(peak)}`, kind: 'lunar', name: e.sd_total ? 'Totale maansverduistering' : e.sd_partial ? 'Maansverduistering' : 'Maan in de bijschaduw', at, peak, when: `${clock(first)} tot ${clock(last)}`, about: ['Maan'], big: e.obscuration > 0.25, covered: e.obscuration,
      text: e.sd_total ? 'De maan kleurt koperrood. Kijken kan veilig met het blote oog.' : e.sd_partial ? `${Math.max(1, Math.round(e.obscuration * 100))}% van de maan wordt donker.` : 'Eén kant van de maan wordt een beetje grauw. Je moet het weten om het te zien.'
    });
  }
  return found;
}

function solar(from: number, to: number): Happening[] {
  const found: Happening[] = [];
  for (let e = SearchLocalSolarEclipse(new Date(from - DAY), HERE); e.peak.time.date.getTime() < to; e = SearchLocalSolarEclipse(new Date(e.peak.time.date.getTime() + 10 * DAY), HERE)) {
    if (e.peak.altitude < 1 || e.obscuration < 0.01) continue;
    const at = e.peak.time.date.getTime();
    found.push({ id: `zonsverduistering-${localDate(at)}`, kind: 'solar', name: 'Zonsverduistering', at, peak: at, when: `${clock(e.partial_begin.time.date.getTime())} tot ${clock(e.partial_end.time.date.getTime())}`, about: ['Zon'], big: true, covered: e.obscuration, text: `Om ${clock(at)} is ${Math.round(e.obscuration * 100)}% van de zon bedekt. Kijk alleen met een eclipsbril.` });
  }
  return found;
}

function full(from: number, to: number): Happening[] {
  const found: Happening[] = [];
  for (let t = SearchMoonPhase(180, new Date(from - DAY), 40)!.date.getTime(); t < to; t = SearchMoonPhase(180, new Date(t + 20 * DAY), 40)!.date.getTime()) {
    const far = distance(Body.Moon, t), near = far < 360_000, noon = noonBefore(t), evening = (altitude(Body.Sun, t) > 0 && t - noon > 18 * HOUR ? noon + DAY : noon) + 10.5 * HOUR;
    found.push({ id: `volle-maan-${localDate(t)}`, kind: 'full', name: near ? 'Supermaan' : 'Volle maan', at: evening, peak: t, when: 'de hele nacht', about: ['Maan'], big: near, text: near ? `Vol en extra dichtbij: ${nl(far / 1000, 0)}.000 km. Met het blote oog is het verschil klein.` : `Precies vol om ${clock(t)}, op ${nl(far / 1000, 0)}.000 km.` });
  }
  return found;
}

/** Two or three that seem to stand next to each other, on the best night. */
function meetings(from: number, to: number): Happening[] {
  const all: [Name, Body][] = [['Maan', Body.Moon], ...PLANETS], open = new Map<string, Happening & { apart: number; night: number }>(), found: (Happening & { apart: number; night: number })[] = [];
  for (let noon = noonBefore(from); noon < to; noon += DAY) {
    const midnight = new Date(noon + 12 * HOUR), rough = all.map(([, b]) => GeoVector(b, midnight, true));
    let steps: number[] | null = null;
    const places = new Map<string, { v: Vector; up: boolean }>(), place = (name: Name, body: Body, t: number) => {
      const key = `${name}${t}`, known = places.get(key);
      if (known) return known;
      const at = new Date(t), { ra, dec, vec } = Equator(body, at, HERE, true, true), made = { v: vec, up: Horizon(at, HERE, ra, dec, 'normal').altitude > (name === 'Maan' ? 4 : 6) };
      places.set(key, made);
      return made;
    };
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const [a, A] = all[i]!, [b, B] = all[j]!, moon = a === 'Maan', most = moon ? 4.5 : 3, key = a + b, was = open.get(key);
      let best: { t: number; apart: number } | null = null;
      if (AngleBetween(rough[i]!, rough[j]!) < most + (moon ? 7 : 1)) {
        if (!steps) {
          const dusk = sunAt(-7, -1, noon), dawn = dusk && sunAt(-7, 1, dusk);
          steps = dusk && dawn ? Array.from({ length: Math.floor((dawn - dusk) / (HOUR / 2)) + 1 }, (_, k) => dusk + k * (HOUR / 2)) : [];
        }
        for (const t of steps) {
          const p = place(a, A, t), q = p.up && place(b, B, t);
          if (!q || !q.up) continue;
          const apart = AngleBetween(p.v, q.v);
          if (apart < most && (!best || apart < best.apart)) best = { t, apart };
        }
      }
      if (!best) { if (was) { found.push(was); open.delete(key); } continue; }
      if (was && was.apart <= best.apart) continue;
      if (Illumination(B, new Date(best.t)).mag > 1.6) continue;
      const up = steps!.filter((t) => place(a, A, t).up && place(b, B, t).up), around = [best.t, best.t];
      while (up.includes(around[0]! - HOUR / 2)) around[0]! -= HOUR / 2;
      while (up.includes(around[1]! + HOUR / 2)) around[1]! += HOUR / 2;
      open.set(key, { id: `${a}-${b}-${localDate(best.t)}`.toLowerCase(), kind: 'meeting', name: `${a} bij ${b}`, at: best.t, peak: best.t, when: `${clock(half(around[0]!))} tot ${clock(half(around[1]!))}`, about: [a, b], big: best.apart < (moon ? 1 : 1.5), apart: best.apart, night: noon, text: '' });
    }
  }
  found.push(...open.values());
  // the moon next to two planets in one night is one thing to look at
  const merged: typeof found = [];
  for (const f of found.sort((a, b) => a.at - b.at)) {
    const same = f.about[0] === 'Maan' && merged.find((m) => m.night === f.night && m.about[0] === 'Maan');
    if (same) { const near = same.apart <= f.apart ? same : f, other = near === same ? f : same; Object.assign(same, near, { about: ['Maan', near.about[1]!, other.about[1]!], big: true }); } else merged.push(f);
  }
  return merged.map(({ night, ...m }) => {
    void night;
    const fists = m.apart < 1 ? 'Er past nog geen pink van je gestrekte arm tussen.' : m.apart < 2.5 ? 'Er past ongeveer een vinger van je gestrekte arm tussen.' : 'Er passen twee of drie vingers van je gestrekte arm tussen.';
    return { ...m, name: m.about.length > 2 ? `${m.about[0]} bij ${listed(m.about.slice(1))}` : m.name, text: `Ze staan ${nl(m.apart)} graden uit elkaar. ${fists}` };
  });
}

function oppositions(from: number, to: number): Happening[] {
  return (['Mars', 'Jupiter', 'Saturnus'] as Name[]).flatMap((name) => {
    const found: Happening[] = [];
    for (let t = SearchRelativeLongitude(bodyOf(name), 0, new Date(from - DAY)).date.getTime(); t < to; t = SearchRelativeLongitude(bodyOf(name), 0, new Date(t + 30 * DAY)).date.getTime()) {
      found.push({ id: `${name.toLowerCase()}-${localDate(t)}`, kind: 'opposition', name: `${name} op zijn mooist`, at: noonBefore(t) + 10.5 * HOUR, peak: t, when: 'de hele nacht', about: [name], big: true, text: `Dichterbij en feller wordt hij deze ronde niet: ${nl(distance(bodyOf(name), t) / 1e6, 0)} miljoen km.` });
    }
    return found;
  });
}

function elongations(from: number, to: number): Happening[] {
  return (['Venus', 'Mercurius'] as Name[]).flatMap((name) => {
    const found: Happening[] = [], body = bodyOf(name);
    for (let e = SearchMaxElongation(body, new Date(from - DAY)); e.time.date.getTime() < to; e = SearchMaxElongation(body, new Date(e.time.date.getTime() + 5 * DAY))) {
      const peak = e.time.date.getTime(), evening = e.visibility === 'evening', noon = noonBefore(peak), at = evening ? sunAt(-6, -1, noon) : sunAt(-6, 1, noon + 8 * HOUR);
      // in autumn evenings and spring mornings it stays too low here to find it
      if (!at || altitude(body, at) < 4) continue;
      const word = evening ? 'avondster' : 'ochtendster';
      found.push({ id: `${name.toLowerCase()}-${localDate(peak)}`, kind: 'elongation', name: `${name} als ${word}`, at, peak, when: `rond ${clock(half(at))}`, about: [name], big: name === 'Venus', evening, text: `Hij staat nu het verst van de zon: ${Math.round(e.elongation)} graden. Kijk laag in het ${evening ? 'westen, na zonsondergang' : 'oosten, voor zonsopkomst'}.` });
    }
    return found;
  });
}

function seasons(from: number, to: number): Happening[] {
  const found: Happening[] = [];
  for (let year = new Date(from).getUTCFullYear(); year <= new Date(to).getUTCFullYear(); year++) {
    const s = Seasons(year);
    for (const [turn, time, name, text] of [
      ['spring', s.mar_equinox, 'Begin van de lente', 'Dag en nacht duren bijna even lang.'], ['summer', s.jun_solstice, 'Langste dag', 'De zon komt dit jaar niet hoger.'],
      ['autumn', s.sep_equinox, 'Begin van de herfst', 'Dag en nacht duren bijna even lang.'], ['winter', s.dec_solstice, 'Kortste dag', 'Vanaf nu worden de dagen weer langer.']
    ] as const) found.push({ id: `${turn}-${year}`, kind: 'season', name, at: time.date.getTime(), peak: time.date.getTime(), when: `om ${clock(time.date.getTime())}`, about: ['Zon'], big: false, turn, text });
  }
  for (let t = from - DAY; t < to;) {
    const a = SearchPlanetApsis(Body.Earth, new Date(t)), at = a.time.date.getTime(), near = a.kind === ApsisKind.Pericenter;
    found.push({ id: `${near ? 'near' : 'far'}-${localDate(at)}`, kind: 'apsis', name: near ? 'Zon het dichtst bij' : 'Zon het verst weg', at, peak: at, when: 'de hele dag', about: ['Zon'], big: false, turn: near ? 'near' : 'far', text: `${nl(a.dist_km / 1e6)} miljoen km. Je merkt er niets van.` });
    t = at + 100 * DAY;
  }
  return found;
}

const FINDERS: Record<string, (from: number, to: number) => Happening[]> = { showers, lunar, solar, full, meetings, oppositions, elongations, seasons };
/** What can be seen from here in this time, in order. An eclipse of the moon takes the place of that full moon. */
export function almanac(from: number, to: number): Happening[] {
  const all = Object.values(FINDERS).flatMap((find) => find(from, to)).filter((h) => h.at >= from && h.at < to).sort((a, b) => a.at - b.at), eclipses = all.filter((h) => h.kind === 'lunar');
  return all.filter((h) => h.kind !== 'full' || !eclipses.some((e) => Math.abs(e.peak - h.peak) < DAY));
}

/** One of each, the first that is worth it, however far away. */
export function examples(from: number, near: Happening[]): Happening[] {
  const first = (test: (h: Happening) => boolean, find: (from: number, to: number) => Happening[]) => {
    const known = near.find(test);
    if (known) return known;
    for (let year = 0; year < 12; year++) { const h = find(from + year * 365 * DAY, from + (year + 1) * 365 * DAY).find((x) => x.at >= from && test(x)); if (h) return h; }
    return null;
  };
  const meeting = near.find((h) => h.kind === 'meeting' && !h.about.includes('Maan')) ?? first((h) => h.kind === 'meeting' && !h.about.includes('Maan'), meetings);
  return [first((h) => h.kind === 'shower' && h.big, showers), first((h) => h.kind === 'solar', solar), first((h) => h.kind === 'lunar' && h.big, lunar), first((h) => h.kind === 'full', full), first((h) => h.kind === 'meeting' && h.about[0] === 'Maan', meetings), meeting,
    first((h) => h.kind === 'opposition', oppositions), first((h) => h.kind === 'elongation' && h.about[0] === 'Venus', elongations), first((h) => h.kind === 'season', seasons), first((h) => h.kind === 'apsis', seasons)].filter((h) => h !== null);
}

/** Where the moon is in the shadow of the earth: across the line away from the sun, east and north, in radii of the earth. */
export function shadowOn(ms: number) {
  const at = new Date(ms), s = GeoVector(Body.Sun, at, true), m = GeoVector(Body.Moon, at, true), far = Math.hypot(s.x, s.y, s.z), n = { x: -s.x / far, y: -s.y / far, z: -s.z / far };
  const flat = Math.hypot(n.x, n.y), east = { x: -n.y / flat, y: n.x / flat, z: 0 }, north = { x: -n.z * east.y, y: n.z * east.x, z: n.x * east.y - n.y * east.x }, R = 6378.1 / KM;
  const along = (m.x * n.x + m.y * n.y + m.z * n.z) / R, x = (m.x * east.x + m.y * east.y) / R, y = (m.x * north.x + m.y * north.y + m.z * north.z) / R, sun = 109.1, away = far / R;
  // the air of the earth makes its shadow a little larger
  const inner = (1 - (along * (sun - 1)) / away) * 1.02, outer = (1 + (along * (sun + 1)) / away) * 1.02, size = 0.2725;
  return { x, y, along, inner, outer, size, depth: (outer + size - Math.hypot(x, y)) / (2 * size) };
}

/** Where the moon is in front of the sun for whoever stands here, in radii of the sun: to the right and up. */
export function biteAt(ms: number) {
  const at = new Date(ms), s = Equator(Body.Sun, at, HERE, true, true), m = Equator(Body.Moon, at, HERE, true, true), wide = 0.2665 / s.dist;
  return { x: (-(m.ra - s.ra) * 15 * Math.cos((s.dec * Math.PI) / 180)) / wide, y: (m.dec - s.dec) / wide, size: ((1737.4 / (m.dist * KM)) * 180) / Math.PI / wide };
}

/** Rarities: one line and where to read more. A drawing is only made when one of them comes near. */
export interface Rarity { name: string; date: string; /** Up to when it stays in the list, for what has a day. */ until?: number; text: string; link: string; at: string }
export const RARITIES: Rarity[] = [
  { name: 'Noorderlicht', date: 'niet vooraf te zeggen', text: 'Een uitbarsting op de zon jaagt deeltjes onze lucht in, en die geven licht. Pas een paar dagen van tevoren is er iets over te zeggen.', link: 'https://www.knmi.nl/kennis-en-datacentrum/uitleg/het-noorderlicht', at: 'KNMI' },
  { name: 'Nieuwe ster: T Coronae Borealis', date: 'kan elke nacht, of pas over jaren', text: 'Deze zwakke ster vlamt ongeveer eens in de 80 jaar op, voor het laatst in 1946. Dan is hij een paar dagen met het blote oog te zien.', link: 'https://earthsky.org/space/blaze-star-nova-corona-borealis-how-to-see-it/', at: 'EarthSky, Engels' },
  { name: 'Maan schuift voor Venus', date: '25 mei 2028', until: Date.UTC(2028, 4, 25, 12), text: 'In de vroege ochtend, bij daglicht. Laag in het oosten, met een verrekijker.', link: 'https://en.wikipedia.org/wiki/Planetary_transits_and_occultations', at: 'Wikipedia, Engels' },
  { name: 'Apophis scheert langs de aarde', date: '13 april 2029', until: Date.UTC(2029, 3, 15), text: 'Een rotsblok van ongeveer 375 meter komt dichterbij dan sommige satellieten: minder dan 32.000 km. Vanuit delen van Europa met het blote oog te zien. Hij raakt ons niet.', link: 'https://www.esa.int/Safety_Security/Planetary_Defence/Apophis', at: 'ESA, Engels' },
  { name: 'Mercurius voor de zon', date: '13 november 2032', until: Date.UTC(2032, 10, 13, 13), text: 'Een zwart stipje schuift over de zon, tot 12:08. Alleen te zien met een telescoop met zonnefilter.', link: 'https://hemel.waarnemen.com/mercurius/transits/mercuriustransit_20321113.html', at: 'hemel.waarnemen.com' },
  { name: 'Maan schuift voor Jupiter', date: '22 november 2034', until: Date.UTC(2034, 10, 22, 6), text: 'Kort voor één uur ’s nachts verdwijnt Jupiter achter de maan.', link: 'https://en.wikipedia.org/wiki/Planetary_transits_and_occultations', at: 'Wikipedia, Engels' },
  { name: 'Komeet Halley', date: 'zomer 2061', until: Date.UTC(2061, 11, 31), text: 'De bekendste komeet komt ongeveer eens in de 76 jaar langs.', link: 'https://science.nasa.gov/solar-system/comets/1p-halley', at: 'NASA, Engels' },
  { name: 'Venus schuift voor Jupiter', date: '22 november 2065', until: Date.UTC(2065, 10, 23), text: 'Twee planeten precies achter elkaar. Dat was voor het laatst in 1818. Het gebeurt dicht bij de zon, dus met het blote oog zie je het niet.', link: 'https://en.wikipedia.org/wiki/Planetary_transits_and_occultations', at: 'Wikipedia, Engels' },
  { name: 'Totale zonsverduistering in Nederland', date: '25 mei 2142', text: 'Pas dan wordt het midden van het land weer helemaal donker. Eerder zie je steeds een hap.', link: 'https://hemel.waarnemen.com/zon/eclipsen/zonsverduistering_21420525.html', at: 'hemel.waarnemen.com' }
];
