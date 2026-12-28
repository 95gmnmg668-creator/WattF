import { Body, Equator, Horizon, Illumination, SearchAltitude, SearchSunLongitude, type Observer } from 'astronomy-engine';
import { HOUR } from './time.ts';

export interface Shower {
  id: string;
  name: string;
  /** Longitude of the sun at the peak, in degrees. The earth is at the same spot every year. */
  sun: number;
  /** Where they seem to come from: right ascension and declination in degrees. */
  ra: number;
  dec: number;
  /** In km per second, when they reach the air. */
  speed: number;
  /** Per hour at the peak, under a perfect sky with that point overhead. */
  most: number;
  /** How quickly it is over: the part that is left after a day, as a power of ten. */
  short: number;
  /** What left the dust behind. */
  parent: string;
}

/** Places, speeds and numbers after the working list of the IMO calendar for 2027. How quickly each of them is over is a rounded value, only used to choose the best night. */
export const SHOWERS: Shower[] = [
  { id: 'quadrantiden', name: 'Quadrantiden', sun: 283.15, ra: 230, dec: 49, speed: 41, most: 80, short: 1.8, parent: 'de rotsachtige planetoïde 2003 EH1' },
  { id: 'lyriden', name: 'Lyriden', sun: 32.32, ra: 271, dec: 34, speed: 49, most: 18, short: 0.22, parent: 'de komeet Thatcher' },
  { id: 'eta-aquariiden', name: 'Eta-Aquariiden', sun: 45.5, ra: 338, dec: -1, speed: 66, most: 50, short: 0.08, parent: 'de komeet Halley' },
  { id: 'perseiden', name: 'Perseïden', sun: 140, ra: 48, dec: 58, speed: 59, most: 110, short: 0.2, parent: 'de komeet Swift-Tuttle' },
  { id: 'orioniden', name: 'Orioniden', sun: 208, ra: 95, dec: 16, speed: 66, most: 20, short: 0.12, parent: 'de komeet Halley' },
  { id: 'leoniden', name: 'Leoniden', sun: 235.27, ra: 152, dec: 22, speed: 71, most: 15, short: 0.39, parent: 'de komeet Tempel-Tuttle' },
  { id: 'geminiden', name: 'Geminiden', sun: 262.2, ra: 112, dec: 33, speed: 35, most: 150, short: 0.4, parent: 'de planetoïde Phaethon' },
  { id: 'ursiden', name: 'Ursiden', sun: 270.7, ra: 217, dec: 76, speed: 33, most: 10, short: 0.6, parent: 'de komeet Tuttle' }
];

export interface ShowerNight { /** The hours in which most of them can be seen, in whole hours. */ from: number; to: number; /** Per hour under a perfect sky, with that point as high as it is then. */ rate: number; /** The moon is up and bright then. */ moonlit: boolean }

/** The peak nearest to this moment. */
export function peakOf({ sun }: Shower, ms: number): number {
  const year = 365.2422 * 24 * HOUR, since = Date.UTC(2000, 2, 20, 7, 35);
  // the list counts from where spring began in 2000, and that point moves on a little every year
  const goal = (sun + ((ms - since) / year) * 0.01397) % 360, about = since + (Math.round((ms - since) / year - goal / 360) + goal / 360) * year;
  return SearchSunLongitude(goal, new Date(about - 6 * 24 * HOUR), 12)!.date.getTime();
}

/** What there is to see of it in the night after this noon. */
export function showerNight(shower: Shower, noon: number, here: Observer, peak = peakOf(shower, noon)): ShowerNight | null {
  if (Math.abs(peak - noon) > 4 * 24 * HOUR) return null;
  const dark = SearchAltitude(Body.Sun, here, -1, new Date(noon), 1, -12)?.date.getTime(), light = SearchAltitude(Body.Sun, here, 1, new Date(dark ?? noon), 1, -12)?.date.getTime();
  if (!dark || !light) return null;
  const rate = (t: number) => shower.most * 10 ** ((-shower.short * Math.abs(t - peak)) / (24 * HOUR)) * Math.max(0, Math.sin((Horizon(new Date(t), here, shower.ra / 15, shower.dec).altitude * Math.PI) / 180));
  const hours: { t: number; rate: number }[] = [];
  for (let t = Math.ceil(dark / HOUR) * HOUR; t <= light; t += HOUR) hours.push({ t, rate: rate(t) });
  const best = hours.reduce((a, b) => (b.rate > a.rate ? b : a), hours[0]!), good = hours.filter((h) => h.rate > best.rate * 0.75);
  const from = Math.min(good[0]!.t, best.t - HOUR), to = Math.max(good.at(-1)!.t, best.t + (best === hours.at(-1) ? 0 : HOUR)), middle = new Date((from + to) / 2);
  const moon = Equator(Body.Moon, middle, here, true, true);
  return { from, to, rate: best.rate, moonlit: Horizon(middle, here, moon.ra, moon.dec).altitude > 5 && Illumination(Body.Moon, middle).phase_fraction > 0.45 };
}
