import { isIce, isSnow, rainOf } from './outside.ts';
import { HOUR, localDate, localHour, ofTheDay, startOfDay } from './time.ts';
import type { WeatherHour } from './types.ts';

type Occasion = 'weekend' | 'beach' | 'work' | 'snow' | 'skate' | 'crisp' | 'kite' | 'fog' | 'grey' | 'clock' | 'light';
/** A wink about the day outside, once a day at most. Nothing depends on it. */
export interface Remark { id: Occasion; title: string; text: string; button: string }

/** Per occasion what it may say, with the answer on the button. */
const WORDS: Record<Occasion, readonly [title: string, button: string][]> = {
  weekend: [
    ['Tijd voor een weekendje weg?', 'Goed idee'], ['Het huis redt zich wel een weekend.', 'Dag huis'], ['Wie pakt de koffers?', 'Ik niet'],
    ['Dit weekend hoort niet binnen.', 'Precies'], ['Twee dagen zon. Wat is het plan?', 'Weg hier']
  ],
  beach: [
    ['Even op het strand gaan liggen?', 'Ik ga al'], ['Dit is ijsjesweer.', 'Twee bolletjes'], ['De bank kan best een dag zonder je.', 'Klopt'],
    ['Wie nu binnen zit, heeft iets uit te leggen.', 'Betrapt'], ['Niets doen mag ook, maar dan wel buiten.', 'Doe ik']
  ],
  work: [
    ['Strandweer. Of moet je weer werken?', 'Helaas'], ['Kan die vergadering ook buiten?', 'Ik vraag het'], ['Lunch je vandaag buiten?', 'Zeker'], ['Ben je vandaag wat eerder klaar?', 'Ik doe mijn best'],
    ['De zon werkt vandaag ook gewoon door.', 'Flauw'], ['Heb je nog een vrije dag over?', 'Even kijken'], ['Na het werk nog even naar buiten?', 'Afgesproken'], ['Wie heeft bedacht dat dit een werkdag is?', 'Ik niet']
  ],
  snow: [
    ['Wie maakt de eerste sneeuwpop?', 'Ik'], ['Sneeuwballen zijn vandaag gratis.', 'Bukken'], ['Buiten wit, binnen warme chocolademelk.', 'Met slagroom'], ['Wie veegt de stoep?', 'Straks']
  ],
  skate: [
    ['Liggen je schaatsen al klaar?', 'In het vet'], ['Zou het ijs al houden?', 'Spannend'], ['Het kriebelt bij iedereen met schaatsen.', 'Bij mij ook']
  ],
  crisp: [
    ['Koud, maar wat een zon.', 'Muts op'], ['Een frisse neus is ook gratis.', 'Ik ga al'], ['Gordijnen open, de zon verwarmt mee.', 'Doe ik'], ['Winterzon telt dubbel.', 'Eens'], ['Even een rondje om?', 'Sjaal om']
  ],
  kite: [
    ['Dit is vliegerweer.', 'Oplaten'], ['Je haar zat vanochtend nog goed.', 'Jammer'], ['Fietsen met wind mee is ook sport.', 'Zeker'], ['De blaadjes ruimen zichzelf op.', 'Bij de buren']
  ],
  fog: [
    ['De overkant is er nog, echt waar.', 'Gelukkig'], ['Wie heeft de wereld uitgezet?', 'Ik niet'], ['Mooi weer om niets te zien.', 'Ik zie het'], ['Zelfs de mist blijft vandaag laag hangen.', 'Snap ik']
  ],
  grey: [
    ['Dit is soepweer.', 'Lekker'], ['Een dag voor een dekentje.', 'Schuif op'], ['Grijs is ook een kleur.', 'Als jij het zegt'], ['De bank heeft op je gewacht.', 'Ik kom'], ['Zullen we doen alsof het zondag is?', 'Graag']
  ],
  clock: [['Vannacht verandert de tijd.', 'Goed om te weten']],
  light: [['De donkerste dagen zijn geweest.', 'Eindelijk'], ['Vanaf nu wint het licht.', 'Mooi'], ['Weer een beetje meer dag vandaag.', 'Graag']]
};

const dry = (w: WeatherHour) => rainOf(w) == null && !isSnow(w) && !isIce(w), foggy = ({ code }: WeatherHour) => code === 45 || code === 48;
/** Warm, dry, sunny and little wind. All limits here are own choices: docs/weer.md. */
const lovely = (w: WeatherHour) => w.temperature >= 23 && w.temperature <= 33 && w.code <= 2 && dry(w) && w.wind < 29;

/** What is left of the hours from 11 to 17 of a day, or nothing when that says too little. */
function afternoon(weather: WeatherHour[], midnight: number, now: number): WeatherHour[] {
  const hours = weather.filter((w) => w.start + HOUR > now && w.start >= midnight + 11 * HOUR && w.start < midnight + 17 * HOUR);
  return hours.length >= 2 ? hours : [];
}
const all = (hours: WeatherHour[], is: (w: WeatherHour) => boolean) => hours.length > 0 && hours.every(is);
const top = (hours: WeatherHour[]) => Math.round(Math.max(...hours.map((w) => w.temperature)));
const degrees = (n: number) => (n === 1 || n === -1 ? `${n} graad` : `${n} graden`).replace('-', '−');

export function remarkOf(now: number, weather: WeatherHour[]): Remark | null {
  const hour = localHour(now), midnight = startOfDay(now), weekday = new Date(midnight + 12 * HOUR).getUTCDay(), [, month, date] = localDate(now).split('-').map(Number) as [number, number, number];
  const say = (id: Occasion, text: string): Remark => { const [title, button] = ofTheDay(WORDS[id], now); return { id, title, text, button }; };
  if (hour < 8 || hour >= 21) return null;

  // a day of 23 or 25 hours
  const change = (startOfDay(now, 2) - startOfDay(now, 1)) / HOUR - 24;
  if (change) return say('clock', change > 0 ? 'De klok gaat een uur terug, dus je kunt een uur langer slapen.' : 'De klok gaat een uur vooruit, dus de nacht duurt een uur korter.');

  if (weekday === 4 || weekday === 5) {
    const [saturday, sunday] = [6, 7].map((d) => afternoon(weather, startOfDay(now, d - weekday), now)) as [WeatherHour[], WeatherHour[]];
    if (all(saturday, lovely) && all(sunday, lovely)) return say('weekend', `Het blijft droog en zonnig, met zaterdag ${top(saturday)} en zondag ${top(sunday)} graden.`);
  }
  const today = afternoon(weather, midnight, now), current = weather.find((w) => now >= w.start && now < w.start + HOUR);
  if (all(today, lovely)) return say(weekday === 0 || weekday === 6 ? 'beach' : 'work', `Het wordt vandaag ${top(today)} graden, met veel zon.`);

  if (current && isSnow(current)) return say('snow', 'Het sneeuwt nu.');
  const before = weather.filter((w) => w.start >= now - 72 * HOUR && w.start < now);
  if (before.length >= 70 && all(before, (w) => w.temperature < 0) && before.reduce((sum, w) => sum + w.temperature, 0) / before.length <= -3) return say('skate', 'Het vriest al drie dagen. Ga alleen het ijs op als het is vrijgegeven.');
  if (all(today, (w) => w.code <= 2 && dry(w) && w.temperature <= 5 && w.wind < 29)) return say('crisp', `Het wordt ${degrees(top(today))}, droog en met veel zon.`);
  if (month >= 9 && month <= 11 && all(today, (w) => dry(w) && !foggy(w) && w.wind >= 25 && w.wind < 50 && (w.gusts ?? 0) < 75)) return say('kite', 'Het blijft vanmiddag droog en het waait flink.');
  if (current && foggy(current)) return say('fog', 'Het is mistig.');
  if (month === 12 && date >= 22 && date <= 27) return say('light', 'Sinds de kortste dag, rond 21 december, worden de dagen weer langer.');
  // there are many of these, so not every day
  if ((month >= 10 || month <= 3) && Math.round(midnight / (24 * HOUR)) % 3 === 0 && all(today, (w) => w.code >= 3) && today.filter((w) => rainOf(w) != null).length >= Math.min(4, today.length)) return say('grey', 'Het blijft vanmiddag grijs en nat.');
  return null;
}
