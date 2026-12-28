import { AngleBetween, ApsisKind, Body, Constellation, Equator, GeoVector, Horizon, Illumination, JupiterMoons, Observer, SearchAltitude, SearchLocalSolarEclipse, SearchPlanetApsis, Seasons, SearchLunarEclipse, SearchMoonPhase, SearchRelativeLongitude, SearchRiseSet } from 'astronomy-engine';
import { clock } from './format.ts';
import { showerNight, SHOWERS } from './showers.ts';
import { HOUR, localDate } from './time.ts';

export type Name = 'Zon' | 'Maan' | 'Venus' | 'Jupiter' | 'Mars' | 'Saturnus' | 'Mercurius';
export interface Spot { azimuth: number; altitude: number }

/** Something that can be seen with the naked eye at this moment. */
export interface Light extends Spot {
  name: Name;
  title: string;
  text: string;
  /** When it sets, or when it gets too light to see it. */
  until: number;
  /** When it stands highest on this night or day. */
  highest: number;
  magnitude: number;
  /** Lit part from 0 to 1, and whether the right side is lit. */
  lit: number;
  right: boolean;
  /** How far the rings of Saturn are tilted towards us, in degrees. */
  tilt: number;
  constellation: string | null;
  /** In kilometres. */
  distance: number;
  /** Its way across the sky while it can be seen. */
  path: Spot[];
}
/** What is worth a small picture on the screen, and what someone reads after a tap. */
export interface Heavens {
  /** For those who cannot see the picture. */
  name: string;
  title: string;
  text: string;
  /** What the picture shows. Empty for shooting stars, which can appear anywhere. */
  about: Name[];
  /** The moon is in the shadow of the earth. */
  red?: boolean;
  /** Something that is there for weeks on end, such as a bright planet. */
  ordinary?: boolean;
  /** It is full moon, so the sun, the earth and the moon stand in one line. */
  full?: boolean;
  /** Place of the moon in front of the sun, in radii of the sun: to the right and up. */
  bite?: { x: number; y: number; size: number };
  lights: Light[];
}

/** The middle of the country. Anywhere in the Netherlands the difference is about one degree, so no address is needed. */
export const HERE = new Observer(52.1, 5.3, 0);
const KM = 149_597_870.7, KM_MOON = 1737.4, FORTNIGHT = 14 * 24 * HOUR, MINUTE = 60_000;

interface Known { name: Name; body: Body; text: string }
const SUN: Known = { name: 'Zon', body: Body.Sun, text: 'Kijk nooit zonder eclipsbril naar de zon.' };
const BODIES: Known[] = [
  { name: 'Maan', body: Body.Moon, text: 'Langs de rand van licht en donker zie je met een verrekijker de kraters het best.' },
  { name: 'Venus', body: Body.Venus, text: 'Na de maan het felste licht aan de nachthemel.' },
  { name: 'Jupiter', body: Body.Jupiter, text: 'Een felle, rustige stip. Met een verrekijker zie je tot vier manen ernaast.' },
  { name: 'Mars', body: Body.Mars, text: 'Je herkent hem aan zijn oranje gloed.' },
  { name: 'Saturnus', body: Body.Saturn, text: 'Een rustige, gelige stip. Voor de ringen heb je een telescoop nodig.' },
  { name: 'Mercurius', body: Body.Mercury, text: 'Een zeldzame gast: hij staat altijd dicht bij de zon en is maar kort te zien.' }
];
const CONSTELLATIONS: Record<string, string> = {
  Aries: 'Ram', Taurus: 'Stier', Gemini: 'Tweelingen', Cancer: 'Kreeft', Leo: 'Leeuw', Virgo: 'Maagd', Libra: 'Weegschaal', Scorpius: 'Schorpioen', Sagittarius: 'Boogschutter',
  Capricornus: 'Steenbok', Aquarius: 'Waterman', Pisces: 'Vissen', Ophiuchus: 'Slangendrager', Cetus: 'Walvis', Orion: 'Orion', Auriga: 'Voerman', Sextans: 'Sextant'
};

function spotOf(body: Body, ms: number): Spot {
  const at = new Date(ms), { ra, dec } = Equator(body, at, HERE, true, true), { azimuth, altitude } = Horizon(at, HERE, ra, dec, 'normal');
  return { azimuth, altitude };
}

const WINDS = ['noorden', 'noordoosten', 'oosten', 'zuidoosten', 'zuiden', 'zuidwesten', 'westen', 'noordwesten'];
const where = ({ azimuth, altitude }: Spot) => `${altitude < 20 ? 'laag' : altitude < 45 ? 'halfhoog' : 'hoog'} in het ${WINDS[Math.round(azimuth / 45) % 8]}`;

function lightAt({ name, body, text }: Known, ms: number, dawn: number, always = false): Light | null {
  const spot = spotOf(body, ms), at = new Date(ms), least = name === 'Zon' ? -1 : name === 'Maan' || name === 'Mercurius' ? 4 : 8;
  const { mag, phase_fraction: lit, ring_tilt: tilt } = Illumination(body, at);
  if (!always && (spot.altitude < least || mag > 1.5)) return null;
  const set = SearchRiseSet(body, HERE, -1, at, 1)?.date.getTime() ?? Infinity, until = name === 'Maan' || name === 'Zon' ? set : Math.min(set, dawn);
  const { ra, dec, dist } = Equator(body, at, HERE, true, true), path = [{ ...spot, at: ms }];
  // back to where it rose and on to where it sets, and not into the next day
  for (const way of [-1, 1]) for (let t = ms, p = { ...spot, at: ms }; p.altitude > -4 && Math.abs(t - ms) < 12 * HOUR;) { t += (way * HOUR) / 6; p = { ...spotOf(body, t), at: t }; if (way < 0) path.unshift(p); else path.push(p); }
  return { name, ...spot, title: `${name === 'Maan' ? 'De maan' : name === 'Zon' ? 'De zon' : name} staat ${where(spot)}.`, text, until, highest: path.reduce((a, b) => (b.altitude > a.altitude ? b : a)).at, magnitude: mag, lit, right: (ra - Equator(Body.Sun, at, HERE, true, true).ra + 24) % 24 < 12, tilt: tilt ?? 0, constellation: CONSTELLATIONS[Constellation(ra, dec).name] ?? null, distance: name === 'Maan' ? away(ms) : dist * KM, path };
}

const away = (ms: number) => { const { x, y, z } = GeoVector(Body.Moon, new Date(ms), true); return Math.hypot(x, y, z) * KM; };
const fullAfter = (ms: number) => SearchMoonPhase(180, new Date(ms), 40)!.date.getTime();

type Headline = Omit<Heavens, 'lights'>;

/** The full moon nearest to this night, and whether it is a special one. */
function fullMoon(ms: number): Headline | null {
  const full = fullAfter(ms - 14 * HOUR), distance = away(full);
  if (full - ms > 14 * HOUR) return null;
  const usual = { full: true, about: ['Maan'] as Name[], name: 'Volle maan', title: 'Het is volle maan.', text: 'Hij staat tegenover de zon en is de hele nacht op.' };
  if (distance > 360_000) return usual;
  let since = full;
  const first = Date.UTC(new Date(full).getUTCFullYear() - 10, 0, 1);
  do since = fullAfter(since - 32 * 24 * HOUR); while (since > first && away(since) > distance);
  const year = Number(localDate(since).slice(0, 4)), now = Number(localDate(full).slice(0, 4));
  return { ...usual, name: 'Supermaan', title: now - year > 1 ? `De grootste volle maan sinds ${year}.` : 'Het is supermaan.', text: 'De maan staat vannacht extra dichtbij. Met het blote oog is het verschil klein.' };
}

function eclipse(ms: number): Headline | null {
  const e = SearchLunarEclipse(new Date(ms - 4 * HOUR)), half = e.sd_partial * MINUTE, peak = e.peak.date.getTime();
  if (!half || Math.abs(peak - ms) > half) return null;
  const total = e.sd_total > 0;
  return { about: ['Maan'], red: total, name: 'Maansverduistering', title: 'De maan schuift door de schaduw van de aarde.', text: total ? 'Op het hoogtepunt kleurt hij koperrood. Kijken kan veilig met het blote oog.' : 'Een deel van de maan wordt donker. Kijken kan veilig met het blote oog.' };
}

let last: { night: string; found: Headline | null } | undefined;
/** Only in the nights in which many of them can be seen from here. */
function fallingStars(ms: number): Headline | null {
  // a night belongs to the day on which it began
  const night = localDate(ms - 11 * HOUR);
  if (last?.night === night) return last.found;
  const noon = Date.parse(`${night}T11:00Z`), found = SHOWERS.filter((s) => s.most >= 80).map((s) => ({ s, seen: showerNight(s, noon, HERE) })).find(({ seen }) => seen && seen.rate >= 50);
  last = { night, found: found ? { about: [], name: 'Vallende sterren vannacht', title: 'Vannacht vallen er veel sterren.', text: `Het zijn de ${found.s.name}. Onder een perfecte hemel ongeveer ${Math.round(found.seen!.rate / 10) * 10} per uur, in het echt minder. Kijk tussen ${clock(found.seen!.from)} en ${clock(found.seen!.to)}, op een donkere plek.` } : null };
  return last.found;
}

function meeting(lights: Light[], ms: number): Headline | null {
  const vector = (l: Light) => GeoVector(BODIES.find((b) => b.name === l.name)!.body, new Date(ms), true);
  for (const [i, a] of lights.entries()) for (const b of lights.slice(i + 1)) {
    const apart = AngleBetween(vector(a), vector(b)), moon = a.name === 'Maan';
    if (apart > (moon ? 6 : 4)) continue;
    // a fist at arm's length is about ten degrees
    return { about: [a.name, b.name], name: moon ? `${b.name} vlak bij de maan` : `${a.name} en ${b.name} vlak bij elkaar`, title: moon ? `De stip naast de maan is ${b.name}.` : `${a.name} en ${b.name} staan vlak bij elkaar.`, text: `Ze lijken buren, maar ${b.name} staat ongeveer ${(b.distance / a.distance).toLocaleString('nl-NL', { maximumSignificantDigits: 2 })} keer zo ver weg.` };
  }
  return null;
}

function best(lights: Light[], ms: number): Headline | null {
  const mercury = lights.find((l) => l.name === 'Mercurius'), planets = lights.filter((l) => l.name !== 'Maan');
  if (mercury) return { about: ['Mercurius'], name: 'Mercurius is even te zien', title: mercury.title, text: mercury.text };
  // opposite the sun a planet is closest and brightest
  const from = planets.filter((l) => l.name !== 'Venus').map((l) => ({ l, off: Math.abs(SearchRelativeLongitude(BODIES.find((b) => b.name === l.name)!.body, 0, new Date(ms - FORTNIGHT)).date.getTime() - ms) }));
  const near = from.filter((f) => f.off < FORTNIGHT).sort((a, b) => a.off - b.off)[0]?.l;
  if (near) return { about: [near.name], name: `${near.name} op zijn mooist`, ordinary: true, title: near.title, text: `Hij staat dicht bij de aarde en is rond deze tijd op zijn felst. ${near.text}` };
  const l = planets[0];
  return l ? { about: [l.name], name: `${l.name} is goed te zien`, ordinary: true, title: l.title, text: l.text } : null;
}

/** By day there is only the sun, and only on a day on which something happens. */
function sunny(ms: number): Heavens | null {
  const sun = lightAt(SUN, ms, Infinity), day = localDate(ms), at = new Date(ms), year = Number(day.slice(0, 4)), on = (t: { date: Date }) => localDate(t.date.getTime()) === day;
  if (!sun) return null;
  const e = SearchLocalSolarEclipse(new Date(ms - 4 * HOUR), HERE), about: Name[] = ['Zon'], lights = [sun];
  if (on(e.peak.time) && ms < e.partial_end.time.date.getTime()) {
    const s = Equator(Body.Sun, at, HERE, true, true), m = Equator(Body.Moon, at, HERE, true, true), wide = 0.2665 / s.dist, size = (KM_MOON / (m.dist * KM)) * (180 / Math.PI) / wide;
    // east is on the left when you look south; right ascension runs to the east
    const flat = { x: (-(m.ra - s.ra) * 15 * Math.cos((s.dec * Math.PI) / 180)) / wide, y: (m.dec - s.dec) / wide }, begins = e.partial_begin.time.date.getTime() > ms;
    return { about, lights, name: 'Zonsverduistering', ...(Math.hypot(flat.x, flat.y) < 1 + size && { bite: { ...flat, size } }), title: begins ? `Om ${clock(e.partial_begin.time.date.getTime())} schuift de maan voor de zon.` : 'De maan schuift voor de zon.', text: `Om ${clock(e.peak.time.date.getTime())} is ${Math.round(e.obscuration * 100)}% bedekt. ${sun.text}` };
  }
  const { mar_equinox: spring, jun_solstice: summer, sep_equinox: autumn, dec_solstice: winter } = Seasons(year), apsis = SearchPlanetApsis(Body.Earth, new Date(ms - 24 * HOUR));
  const found = on(summer) ? ['Zonnewende', 'Vandaag is de langste dag.', 'De zon komt dit jaar niet hoger. Vanaf morgen worden de dagen korter.']
    : on(winter) ? ['Zonnewende', 'Vandaag is de kortste dag.', 'De zon blijft dit jaar niet lager. Vanaf nu worden de dagen langer.']
    : on(spring) ? ['Lente-equinox', 'De lente begint.', 'De zon staat vandaag recht boven de evenaar.'] : on(autumn) ? ['Herfst-equinox', 'De herfst begint.', 'De zon staat vandaag recht boven de evenaar.']
    : on(apsis.time) ? (apsis.kind === ApsisKind.Pericenter ? ['Perihelium', 'De zon is vandaag het dichtst bij.', 'Toch is het winter: de stand van de aarde telt, niet de afstand.'] : ['Aphelium', 'De zon is vandaag het verst weg.', 'Toch is het zomer: de stand van de aarde telt, niet de afstand.']) : null;
  return found && { about, lights, name: found[0]!, title: found[1]!, text: found[2]! };
}

export interface Companion { name: string; x: number; y: number }
/** The four large moons, as seen from here with north at the top, in radii of Jupiter. One behind or in front of the planet is left out. */
export function moonsOfJupiter(ms: number): Companion[] {
  const g = GeoVector(Body.Jupiter, new Date(ms), true), far = Math.hypot(g.x, g.y, g.z), n = { x: g.x / far, y: g.y / far, z: g.z / far };
  const flat = Math.hypot(n.x, n.y), east = { x: -n.y / flat, y: n.x / flat }, up = { x: -n.z * east.y, y: n.z * east.x, z: n.x * east.y - n.y * east.x };
  // what is seen now left there earlier
  const m = JupiterMoons(new Date(ms - (far * KM) / 299.792458)), size = 71_492 / KM;
  return ([['Io', m.io], ['Europa', m.europa], ['Ganymedes', m.ganymede], ['Callisto', m.callisto]] as const)
    .map(([name, v]) => ({ name, x: -(v.x * east.x + v.y * east.y) / size, y: (v.x * up.x + v.y * up.y + v.z * up.z) / size }))
    .filter(({ x, y }) => Math.hypot(x, y) > 1.1);
}

/** What can be seen in the sky at this moment, or null when there is nothing worth a picture. The weather is not taken into account. */
export function heavensAt(ms: number): Heavens | null {
  const height = spotOf(Body.Sun, ms).altitude;
  if (height > -7) return height > 0 ? sunny(ms) : null;
  const at = new Date(ms), dawn = SearchAltitude(Body.Sun, HERE, 1, at, 1, -7)?.date.getTime() ?? Infinity;
  const lights = BODIES.flatMap((b) => lightAt(b, ms, dawn) ?? []), moon = lights.some((l) => l.name === 'Maan');
  const falling = fallingStars(ms);
  const first = (moon && eclipse(ms))
    || falling
    || (moon && fullMoon(ms)) || meeting(lights, ms) || best(lights, ms);
  return first ? { ...first, lights } : null;
}

/** For whoever wants to look at the sky anyway: also by day, and when nothing special is going on. */
export function skyAbove(ms: number): Heavens {
  const special = heavensAt(ms);
  if (special) return special;
  const sun = lightAt(SUN, ms, Infinity);
  if (sun) return { about: ['Zon'], lights: [sun], name: 'De zon', title: sun.title, text: 'De sterren en planeten staan er nu ook, maar het daglicht is feller.' };
  // at dusk, or on a night without a bright planet: whatever stands highest
  const [first] = BODIES.map((b) => lightAt(b, ms, Infinity, true)!).sort((a, b) => b.altitude - a.altitude) as [Light];
  const up = first.altitude > 0;
  return { about: [first.name], lights: [up ? first : { ...first, title: `${first.name === 'Maan' ? 'De maan' : first.name} staat nu onder de horizon.` }], name: first.name === 'Maan' ? 'De maan' : first.name, title: up ? first.title : 'Er staat nu geen planeet aan de hemel.', text: up ? first.text : 'Sterren zie je wel, als het donker en helder is.' };
}
