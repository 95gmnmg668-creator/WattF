import { rainOf } from './outside.ts';
import { HOUR, localHour, ofTheDay, startOfDay } from './time.ts';
import type { WeatherHour } from './types.ts';

/** A wink on days that are too nice to stay inside. */
export interface NiceDay { id: 'weekend' | 'beach' | 'work'; title: string; text: string; button: string }

type Words = readonly [title: string, button: string][];
const WEEKEND: Words = [
  ['Tijd voor een weekendje weg?', 'Goed idee'], ['Het huis redt zich wel een weekend.', 'Dag huis'], ['Wie pakt de koffers?', 'Ik niet'],
  ['Dit weekend hoort niet binnen.', 'Precies'], ['Twee dagen zon. Wat is het plan?', 'Weg hier']
];
const BEACH: Words = [
  ['Even op het strand gaan liggen?', 'Ik ga al'], ['Dit is ijsjesweer.', 'Twee bolletjes'], ['De bank kan best een dag zonder je.', 'Klopt'],
  ['Wie nu binnen zit, heeft iets uit te leggen.', 'Betrapt'], ['Niets doen mag ook, maar dan wel buiten.', 'Doe ik']
];
const WORK: Words = [
  ['Strandweer. Of moet je weer werken?', 'Helaas'], ['Kan die vergadering ook buiten?', 'Ik vraag het'], ['Lunch je vandaag buiten?', 'Zeker'], ['Ben je vandaag wat eerder klaar?', 'Ik doe mijn best'],
  ['De zon werkt vandaag ook gewoon door.', 'Flauw'], ['Heb je nog een vrije dag over?', 'Even kijken'], ['Na het werk nog even naar buiten?', 'Afgesproken'], ['Wie heeft bedacht dat dit een werkdag is?', 'Ik niet']
];

/** Warm, dry, sunny and little wind. Own choice: docs/weer.md. */
const lovely = (w: WeatherHour) => w.temperature >= 23 && w.temperature <= 33 && w.code <= 2 && rainOf(w) == null && w.wind < 29;

/** The warmest hour of a day that is nice all afternoon, from `now` on. null for any other day. */
function warmest(weather: WeatherHour[], midnight: number, now: number): number | null {
  const hours = weather.filter((w) => w.start + HOUR > now && w.start >= midnight + 11 * HOUR && w.start < midnight + 17 * HOUR);
  return hours.length >= 2 && hours.every(lovely) ? Math.round(Math.max(...hours.map((w) => w.temperature))) : null;
}

export function niceDay(now: number, weather: WeatherHour[]): NiceDay | null {
  const hour = localHour(now), midnight = startOfDay(now), weekday = new Date(midnight + 12 * HOUR).getUTCDay();
  const say = (id: NiceDay['id'], words: Words, text: string): NiceDay => { const [title, button] = ofTheDay(words, now); return { id, title, text, button }; };
  if (hour < 8 || hour >= 21) return null;
  if (weekday === 4 || weekday === 5) {
    const [saturday, sunday] = [6, 7].map((d) => warmest(weather, startOfDay(now, d - weekday), now));
    if (saturday != null && sunday != null) return say('weekend', WEEKEND, `Het blijft droog en zonnig, met zaterdag ${saturday} en zondag ${sunday} graden.`);
  }
  const today = warmest(weather, midnight, now);
  if (today == null) return null;
  const text = `Het wordt vandaag ${today} graden, met veel zon.`;
  return weekday === 0 || weekday === 6 ? say('beach', BEACH, text) : say('work', WORK, text);
}
