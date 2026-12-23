import { AngleBetween, Body, Constellation, Equator, GeoVector, Horizon, Illumination, Observer, SearchAltitude, SearchLunarEclipse, SearchMoonPhase, SearchRelativeLongitude, SearchRiseSet } from 'astronomy-engine';
import { HOUR, localDate } from './time.ts';

export type Name = 'Maan' | 'Venus' | 'Jupiter' | 'Mars' | 'Saturnus' | 'Mercurius';
export interface Spot { azimuth: number; altitude: number }

/** Something that can be seen with the naked eye at this moment. */
export interface Light extends Spot {
  name: Name;
  title: string;
  text: string;
  /** When it sets, or when it gets too light to see it. */
  until: number;
  constellation: string | null;
  /** In kilometres. */
  distance: number;
  /** Its way across the sky while it can be seen. */
  path: Spot[];
}
/** What is worth a line on the screen, and what someone reads after a tap. */
export interface Heavens { line: string; title: string; text: string; /** null for shooting stars, which can appear anywhere. */ about: Name | null; lights: Light[] }

/** The middle of the country. Anywhere in the Netherlands the difference is about one degree, so no address is needed. */
const HERE = new Observer(52.1, 5.3, 0);
const KM = 149_597_870.7, MINUTE = 60_000;

const BODIES: { name: Name; body: Body; text: string }[] = [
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

/** Nights with many shooting stars, and per hour under a perfect sky. After the IMO calendar for 2027; the date is that of the morning. */
const SHOWERS: Record<string, { name: string; most: number }> = {
  '01-04': { name: 'Quadrantiden', most: 80 }, '08-13': { name: 'Perseïden', most: 110 }, '12-14': { name: 'Geminiden', most: 150 }, '12-15': { name: 'Geminiden', most: 150 }
};

function spotOf(body: Body, ms: number): Spot {
  const at = new Date(ms), { ra, dec } = Equator(body, at, HERE, true, true), { azimuth, altitude } = Horizon(at, HERE, ra, dec, 'normal');
  return { azimuth, altitude };
}

const WINDS = ['noorden', 'noordoosten', 'oosten', 'zuidoosten', 'zuiden', 'zuidwesten', 'westen', 'noordwesten'];
const where = ({ azimuth, altitude }: Spot) => `${altitude < 20 ? 'laag' : altitude < 45 ? 'halfhoog' : 'hoog'} in het ${WINDS[Math.round(azimuth / 45) % 8]}`;

function lightAt({ name, body, text }: (typeof BODIES)[number], ms: number, dawn: number): Light | null {
  const spot = spotOf(body, ms), at = new Date(ms), least = name === 'Maan' || name === 'Mercurius' ? 4 : 8;
  if (spot.altitude < least || Illumination(body, at).mag > 1.5) return null;
  const set = SearchRiseSet(body, HERE, -1, at, 1)?.date.getTime() ?? Infinity, until = name === 'Maan' ? set : Math.min(set, dawn);
  const { ra, dec, dist } = Equator(body, at, HERE, true, true), path: Spot[] = [spot];
  // back to where it rose and on to where it sets, and not into the next day
  for (const way of [-1, 1]) for (let t = ms, p = spot; p.altitude > -4 && Math.abs(t - ms) < 12 * HOUR;) { t += (way * HOUR) / 2; p = spotOf(body, t); if (way < 0) path.unshift(p); else path.push(p); }
  return { name, ...spot, title: `${name === 'Maan' ? 'De maan' : name} staat ${where(spot)}.`, text, until, constellation: CONSTELLATIONS[Constellation(ra, dec).name] ?? null, distance: name === 'Maan' ? away(ms) : dist * KM, path };
}

const away = (ms: number) => { const { x, y, z } = GeoVector(Body.Moon, new Date(ms), true); return Math.hypot(x, y, z) * KM; };
const fullAfter = (ms: number) => SearchMoonPhase(180, new Date(ms), 40)!.date.getTime();

type Headline = Omit<Heavens, 'lights'>;

/** The full moon nearest to this night, and whether it is a special one. */
function fullMoon(ms: number): Headline | null {
  const full = fullAfter(ms - 14 * HOUR), distance = away(full);
  if (full - ms > 14 * HOUR) return null;
  const usual = { about: 'Maan' as const, line: 'Volle maan', title: 'Het is volle maan.', text: 'Hij staat tegenover de zon en is de hele nacht op.' };
  if (distance > 360_000) return usual;
  let since = full;
  const first = Date.UTC(new Date(full).getUTCFullYear() - 10, 0, 1);
  do since = fullAfter(since - 32 * 24 * HOUR); while (since > first && away(since) > distance);
  const year = Number(localDate(since).slice(0, 4)), now = Number(localDate(full).slice(0, 4));
  return { ...usual, line: 'Supermaan', title: now - year > 1 ? `De grootste volle maan sinds ${year}.` : 'Het is supermaan.', text: 'De maan staat vannacht extra dichtbij. Met het blote oog is het verschil klein.' };
}

function eclipse(ms: number): Headline | null {
  const e = SearchLunarEclipse(new Date(ms - 4 * HOUR)), half = e.sd_partial * MINUTE, peak = e.peak.date.getTime();
  if (!half || Math.abs(peak - ms) > half) return null;
  const total = e.sd_total > 0;
  return { about: 'Maan', line: 'Maansverduistering', title: 'De maan schuift door de schaduw van de aarde.', text: total ? 'Op het hoogtepunt kleurt hij koperrood. Kijken kan veilig met het blote oog.' : 'Een deel van de maan wordt donker. Kijken kan veilig met het blote oog.' };
}

function meeting(lights: Light[], ms: number): Headline | null {
  const vector = (l: Light) => GeoVector(BODIES.find((b) => b.name === l.name)!.body, new Date(ms), true);
  for (const [i, a] of lights.entries()) for (const b of lights.slice(i + 1)) {
    const apart = AngleBetween(vector(a), vector(b)), moon = a.name === 'Maan';
    if (apart > (moon ? 6 : 4)) continue;
    // a fist at arm's length is about ten degrees
    return { about: b.name, line: moon ? `${b.name} vlak bij de maan` : `${a.name} en ${b.name} vlak bij elkaar`, title: moon ? `De stip naast de maan is ${b.name}.` : `${a.name} en ${b.name} staan vlak bij elkaar.`, text: `Ze lijken buren, maar ${b.name} staat ongeveer ${(b.distance / a.distance).toLocaleString('nl-NL', { maximumSignificantDigits: 2 })} keer zo ver weg.` };
  }
  return null;
}

function best(lights: Light[], ms: number): Headline | null {
  const mercury = lights.find((l) => l.name === 'Mercurius'), planets = lights.filter((l) => l.name !== 'Maan');
  if (mercury) return { about: 'Mercurius', line: 'Mercurius is even te zien', title: mercury.title, text: mercury.text };
  for (const l of planets) {
    if (l.name === 'Venus') continue;
    // opposite the sun a planet is closest and brightest
    const body = BODIES.find((b) => b.name === l.name)!.body, near = SearchRelativeLongitude(body, 0, new Date(ms - 14 * 24 * HOUR)).date.getTime();
    if (near - ms < 14 * 24 * HOUR) return { about: l.name, line: `${l.name} op zijn mooist`, title: l.title, text: `Hij staat nu op zijn dichtst bij de aarde en is feller dan anders. ${l.text}` };
  }
  const l = planets[0];
  return l ? { about: l.name, line: `${l.name} is goed te zien`, title: l.title, text: l.text } : null;
}

/** What can be seen in the sky at this moment, or null when there is nothing worth a line. The weather is not taken into account. */
export function heavensAt(ms: number): Heavens | null {
  if (spotOf(Body.Sun, ms).altitude > -7) return null;
  const at = new Date(ms), dawn = SearchAltitude(Body.Sun, HERE, 1, at, 1, -7)?.date.getTime() ?? Infinity;
  const lights = BODIES.flatMap((b) => lightAt(b, ms, dawn) ?? []), moon = lights.some((l) => l.name === 'Maan');
  // the night of a shower starts on the evening before
  const shower = SHOWERS[localDate(ms + 2 * HOUR).slice(5)];
  const first = (moon && eclipse(ms))
    || (shower && { about: null, line: 'Vallende sterren vannacht', title: 'Vannacht vallen er veel sterren.', text: `Het zijn de ${shower.name}. Onder een perfecte hemel tot ${shower.most} per uur, in het echt minder. Kijk na middernacht, op een donkere plek.` })
    || (moon && fullMoon(ms)) || meeting(lights, ms) || best(lights, ms);
  return first ? { ...first, lights } : null;
}
