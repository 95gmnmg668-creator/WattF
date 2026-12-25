import type { Body } from 'astronomy-engine';
import type { CraftId } from './craft.ts';

export type Id = `${Body.Sun | Body.Mercury | Body.Venus | Body.Earth | Body.Moon | Body.Mars | Body.Jupiter | Body.Saturn | Body.Uranus | Body.Neptune}`;
/** Where you can be: at a planet, at a spacecraft, on the ground under the sky, or next to a few that stand in line. */
export type Spot = Id | CraftId | 'Sky' | 'Line';
export interface Info {
  id: Id;
  name: string;
  /** Radius in the drawing. */
  size: number;
  /** Smallest radius in the overview, in pixels. */
  least: number;
  /** How far away to stand, in radii. */
  near?: number;
  /** The average colour of its map, for as long as that has not come in. */
  tint: [number, number, number];
  /** Colour and strength of the light in its atmosphere. */
  air?: [number, number, number, number];
  relief?: boolean;
  /** There are sharper maps for when you are close. */
  sharp?: boolean;
  /** Only clouds to see: how strongly they swirl. */
  wind?: number;
  /** How much flatter than a ball, by turning fast. */
  flat?: number;
  /** In days. */
  year?: number;
  text: string;
  facts: [string, string][];
  /** Name, explanation, latitude and longitude on the map. */
  places?: [string, string, number, number][];
}

export const BODIES: Info[] = [
  { id: 'Sun', tint: [241, 136, 40], name: 'Zon', size: 2, least: 13, near: 4.6,
    text: 'Alles hier draait om de zon. Van al het materiaal in het zonnestelsel zit 99,8% in deze ene ster.',
    facts: [['Doorsnede', '1,39 miljoen km'], ['Oppervlak', '5.500 °C'], ['Leeftijd', '4,6 miljard jaar']] },
  { id: 'Mercury', tint: [119, 110, 101], name: 'Mercurius', relief: true, sharp: true, size: 0.2, least: 3.2, year: 87.97,
    text: 'Overdag 430 graden, ’s nachts 180 graden onder nul. Er is bijna geen lucht die de warmte vasthoudt.',
    facts: [['Doorsnede', '4.879 km'], ['Eén dag', '176 aardse dagen'], ['Eén jaar', '88 dagen']] },
  { id: 'Venus', tint: [220, 201, 160], name: 'Venus', wind: 0.6, size: 0.36, least: 4.8, year: 224.7, air: [1, 0.86, 0.6, 1.1],
    text: 'De heetste planeet: 465 graden, onder een dicht dek van zwavelzuurwolken dat nooit opentrekt.',
    facts: [['Doorsnede', '12.104 km'], ['Eén dag', '117 aardse dagen'], ['Eén jaar', '225 dagen']] },
  { id: 'Earth', tint: [57, 69, 87], name: 'Aarde', relief: true, sharp: true, size: 0.38, least: 5.2, year: 365.26, air: [0.35, 0.62, 1, 1.5],
    text: 'De enige plek waarvan we weten dat er leven is. De luchtlaag is dunner dan de schil van een appel.',
    facts: [['Doorsnede', '12.742 km'], ['Eén dag', '24 uur'], ['Eén jaar', '365 dagen']],
    places: [['Nederland', 'Hier ben je nu', 52.1, 5.3], ['Sahara', 'Zo groot als China', 23, 10]] },
  { id: 'Moon', tint: [166, 163, 155], name: 'Maan', relief: true, sharp: true, size: 0.104, least: 1.3,
    text: 'Je ziet altijd dezelfde kant. Hij schuift elk jaar bijna vier centimeter verder van ons weg.',
    facts: [['Doorsnede', '3.474 km'], ['Eén dag', '29,5 aardse dagen'], ['Rond de aarde', '27,3 dagen']],
    places: [['Zee van Rust', 'Landing van Apollo 11', 0.7, 23.5], ['Tycho', 'Krater van 85 km', -43.3, -11.4], ['Copernicus', 'Krater van 93 km', 9.6, -20.1]] },
  { id: 'Mars', tint: [135, 85, 59], name: 'Mars', relief: true, sharp: true, size: 0.27, least: 4.2, year: 686.98, air: [0.95, 0.6, 0.42, 0.55],
    text: 'Een koude woestijn, rood van het roest. Een dag duurt er bijna even lang als bij ons.',
    facts: [['Doorsnede', '6.779 km'], ['Eén dag', '24 uur en 40 min'], ['Eén jaar', '687 dagen']],
    places: [['Olympus Mons', 'Vulkaan van 22 km hoog', 18.6, -134], ['Valles Marineris', 'Kloof van 4.000 km', -13, -65], ['Syrtis Major', 'Donker basaltveld', 8, 69.5]] },
  { id: 'Jupiter', tint: [167, 161, 150], name: 'Jupiter', wind: 1, flat: 0.065, size: 1.2, least: 10, year: 4332.6, air: [0.9, 0.78, 0.62, 0.45],
    text: 'De reus. Alle andere planeten samen passen er ruim in, en in de Grote Rode Vlek past de hele aarde.',
    facts: [['Doorsnede', '139.820 km'], ['Eén dag', '9 uur en 56 min'], ['Eén jaar', '11,9 jaar']],
    places: [['Grote Rode Vlek', 'Storm, groter dan de aarde', -20.5, -48]] },
  { id: 'Saturn', tint: [208, 193, 163], name: 'Saturnus', wind: 0.6, flat: 0.098, size: 1, least: 7.5, near: 6.4, year: 10_759, air: [1, 0.88, 0.62, 0.4],
    text: 'De ringen zijn ruim 270.000 kilometer breed, maar op de meeste plekken maar een meter of tien dik.',
    facts: [['Doorsnede', '116.460 km'], ['Eén dag', '10 uur en 34 min'], ['Eén jaar', '29,4 jaar']],
    places: [['Noordpool', 'Storm met zes hoeken', 84, 0]] },
  { id: 'Uranus', tint: [155, 203, 209], name: 'Uranus', wind: 0.15, flat: 0.023, size: 0.62, least: 5.5, year: 30_687, air: [0.6, 0.92, 1, 0.7],
    text: 'Hij ligt op zijn kant en rolt als een bal om de zon. Een zomer duurt er ruim twintig jaar.',
    facts: [['Doorsnede', '50.724 km'], ['Eén dag', '17 uur en 14 min'], ['Eén jaar', '84 jaar']] },
  { id: 'Neptune', tint: [54, 80, 168], name: 'Neptunus', wind: 0.6, flat: 0.017, size: 0.6, least: 5.5, year: 60_190, air: [0.35, 0.55, 1, 0.9],
    text: 'De verste planeet. De wind haalt er ruim 2.000 kilometer per uur, harder dan waar ook in het zonnestelsel.',
    facts: [['Doorsnede', '49.244 km'], ['Eén dag', '16 uur en 7 min'], ['Eén jaar', '165 jaar']] }
];

const SMALL = import.meta.glob<string>('./small/*.webp', { eager: true, query: '?url', import: 'default' });
/** The small picture of a planet in the row at the bottom. */
export const faceOf = (id: Id) => SMALL[`./small/${id.toLowerCase()}.webp`]!;
