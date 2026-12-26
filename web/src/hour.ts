import { isIce, isSnow, rainOf, type Outside } from '../../shared/outside.ts';
import type { WeatherHour } from '../../shared/types.ts';
import { coverOf } from './Sky.tsx';

const CLOUD = 'M7 15a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 17 6.5 4.3 4.3 0 0 1 17.5 15z', LOW = 'M8 20a3.5 3.5 0 0 1-.3-7A4.9 4.9 0 0 1 17 12.3 3.9 3.9 0 0 1 17.5 20z';
export const OUTSIDE: Record<Outside, string> = {
  rain: `${CLOUD}M8 18.5l-1 3M12.5 18.5l-1 3M17 18.5l-1 3`, drizzle: `${CLOUD}M8 19h.01M12.5 19h.01M17 19h.01`, snow: `${CLOUD}M8 19h.01M12 21.5h.01M16 19h.01`, thunder: `${CLOUD}M13 11.5l-3 5h4l-3 5`,
  wind: 'M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7a2.5 2.5 0 1 1-2.5 2.5', fog: 'M4 7h16M6 12h12M4 17h16', ice: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9'
};
export const JACKET = 'M9 3l3 3 3-3 5 3 1.5 8-3 .5-.5-4V21H6v-10.5l-.5 4-3-.5L4 6zM12 6v15';
export const SKY = {
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4', moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z',
  sunny: `${LOW}M5 10.5a4 4 0 0 1 6.5-4M8.5 1.5v1.5M2.3 4.3l1 1M14.7 4.3l-1 1M.8 10h1.5`, moony: `${LOW}M5.5 10.5A5.5 5.5 0 0 1 8.5 2.5a5 5 0 0 0 5.5 4.3`, cloud: 'M7 18a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 17 9.5 4.3 4.3 0 0 1 17.5 18z'
};

/** One hour as a drawing and in a word. */
export function weatherIn(w: WeatherHour): { icon: string; word: string } {
  const rain = rainOf(w), cover = coverOf(w);
  if (isIce(w)) return { icon: OUTSIDE.ice, word: 'ijzel' };
  if (w.code >= 95) return { icon: OUTSIDE.thunder, word: 'onweer' };
  if (isSnow(w)) return { icon: OUTSIDE.snow, word: 'sneeuw' };
  if (rain) return { icon: OUTSIDE[rain === 'drizzle' ? 'drizzle' : 'rain'], word: rain === 'drizzle' ? 'motregen' : rain === 'heavy' ? 'harde regen' : 'regen' };
  if (w.code === 45 || w.code === 48) return { icon: OUTSIDE.fog, word: 'mist' };
  if (cover >= 0.85) return { icon: SKY.cloud, word: 'bewolkt' };
  if (cover >= 0.4) return { icon: w.isDay ? SKY.sunny : SKY.moony, word: 'half bewolkt' };
  return w.isDay ? { icon: SKY.sun, word: 'zonnig' } : { icon: SKY.moon, word: 'helder' };
}
