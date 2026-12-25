import type { Id } from './bodies.ts';

export type CraftId = 'Parker' | 'ISS' | 'Artemis' | 'Hubble' | 'Webb' | 'Roman' | 'MRO' | 'Juno' | 'Cassini' | 'Voyager2' | 'Voyager1';
type Axis = [number, number, number];
/** A direction, put together from others with their share: to the sun, across it, the north of the drawing, up from the planet, to the right in the picture, the way you look, and the pole of the planet on the sunny side. */
export type Mix = Partial<Record<'sun' | 'side' | 'north' | 'up' | 'right' | 'look' | 'pole', number>>;
export interface Craft {
  id: CraftId;
  /** In the row of small pictures. */
  short: string;
  name: string;
  text: string;
  facts: [string, string][];
  note: string;
  /** Which files in `craft/`. */
  model: string;
  /** Next to what it is, and how far from its middle in radii. The two Voyagers are on their own. */
  at?: Id;
  away?: number;
  /** Above the day side: how far around from the sun and how far towards the pole, in radians. */
  over?: { aside: number; lift: number };
  /** Or beyond its planet, seen from the sun: how far beside that line, in radii across and to the north, and which way you look. */
  beyond?: { beside: [number, number]; look: Mix };
  /** Which side of the model points where: the first exactly, the second as much as possible. Chosen by eye. */
  turned?: [Axis, Mix, Axis, Mix];
  /** Half its size in the drawing. */
  size: number;
  /** How much more room to leave around it. */
  room?: number;
  /** The part to look at, in the model. */
  middle?: Axis;
  /** What throws its shadow over the rest: the side that faces the sun, where it is and how wide. */
  shield?: { towards: Axis; from: Axis; wide: number };
}

const LIVE = 'De plek is niet live en het model is veel te groot getekend. Model: NASA, aangepast.', FAR = 'Richting en afstand zijn berekend. In het echt is het hier bijna donker. Model: NASA, aangepast.', DISH: Craft['shield'] = { towards: [0, 1, 0], from: [0, -0.33, -0.5], wide: 0.23 };

/** Famous spacecraft, from the sun outwards. */
export const CRAFT: Craft[] = [
  { id: 'Parker', short: 'Parker', name: 'Parker', model: 'parker', at: 'Sun', away: 2.3, beyond: { beside: [0, 0], look: { sun: 0.68, side: 0.73, north: -0.1 } }, turned: [[0, 0, -1], { sun: 1 }, [0, 1, 0], { north: 0.9, side: -0.45 }], size: 0.2, middle: [0, 0, -0.45], shield: { towards: [0, 0, -1], from: [0, 0, -0.93], wide: 0.42 },
    text: 'Niets wat mensen maakten kwam ooit dichter bij de zon. Het witte hitteschild wijst altijd naar de zon en houdt de rest koel.', facts: [['Vertrokken', '12 augustus 2018'], ['Dichtst bij de zon', '6,2 miljoen km'], ['Topsnelheid', '690.000 km per uur'], ['Hitteschild', 'Ruim 900 graden']], note: LIVE },
  { id: 'ISS', short: 'ISS', name: 'ISS', model: 'iss', at: 'Earth', away: 1.17, turned: [[0, 1, 0], { up: 1 }, [0, 0, 1], { right: 0.85, look: 0.5 }], size: 0.042, room: 1.22,
    text: 'Sinds november 2000 wonen en werken hier onafgebroken mensen. Soms zie je hem ’s avonds als een heldere stip overkomen.', facts: [['Hoogte', 'Ruim 400 km'], ['Snelheid', '27.600 km per uur'], ['Rondje om de aarde', 'Anderhalf uur'], ['Lengte', '109 meter']], note: LIVE },
  { id: 'Artemis', short: 'Artemis II', name: 'Artemis II', model: 'orion', at: 'Moon', away: 2, size: 0.02, room: 2.5,
    text: 'In april 2026 vlogen er weer mensen om de maan, voor het eerst sinds 1972. Vier astronauten gingen in hun Orion verder van huis dan wie ook ooit.', facts: [['Vertrokken', '1 april 2026'], ['Onderweg', 'Ruim 9 dagen'], ['Verst van de aarde', '406.772 km'], ['Aan boord', '4 mensen']], note: 'Een terugblik. Baan: NASA, vluchtgegevens van 2 april 2026. De maan staat hier stil en alles is te groot getekend. Orion is zelf getekend.' },
  { id: 'Hubble', short: 'Hubble', name: 'Hubble', model: 'hubble', at: 'Earth', away: 1.22, turned: [[0, 1, 0], { up: 0.8, right: 0.62, look: -0.25 }, [0, 0, 1], { look: -1 }], size: 0.036, room: 1.42,
    text: 'Kijkt sinds 1990 vanaf boven de dampkring het heelal in. De Krabnevel, de Ringnevel en de Zuilen bij Ver weg zijn zijn foto’s.', facts: [['Hoogte', 'Ongeveer 475 km'], ['Spiegel', '2,4 meter'], ['Rondje om de aarde', 'Anderhalf uur'], ['Lengte', '13 meter']], note: LIVE },
  { id: 'Webb', short: 'Webb', name: 'James Webb', model: 'webb', at: 'Earth', away: 7, beyond: { beside: [-2.6, 0.6], look: { sun: 0.85, side: 0.5, north: -0.16 } }, turned: [[0, 1, 0], { sun: -1 }, [0, 0, 1], { side: -0.9, north: 0.45 }], size: 0.13, shield: { towards: [0, -1, 0], from: [0, -0.32, 0], wide: 1.3 },
    text: 'Vangt met een gouden spiegel infrarood licht op, ook van de eerste sterrenstelsels. Het zonnescherm is zo groot als een tennisbaan en houdt hem ijskoud.', facts: [['Vertrokken', '25 december 2021'], ['Van de aarde', '1,5 miljoen km'], ['Spiegel', '6,5 meter'], ['Temperatuur', '233 graden onder nul']], note: LIVE },
  { id: 'Roman', short: 'Roman', name: 'Roman', model: 'roman', at: 'Earth', away: 7, beyond: { beside: [3, 1.2], look: { sun: -0.55, side: -0.72, north: -0.36 } }, turned: [[0, 1, 0], { sun: 1, north: 0.35 }, [-1, 0, 0], { side: 0.75, north: 0.5, sun: 0.2 }], size: 0.12,
    text: 'De nieuwste grote telescoop van NASA. Hij kijkt net zo scherp als Hubble, maar ziet in één keer een veel groter stuk hemel. Zijn foto van de Carinanevel staat bij Ver weg.', facts: [['Vertrokken', '30 augustus 2026'], ['Van de aarde', '1,5 miljoen km'], ['Spiegel', '2,4 meter'], ['Blikveld', '100 keer Hubble']], note: LIVE },
  { id: 'MRO', short: 'MRO', name: 'MRO', model: 'mro', at: 'Mars', away: 1.24, turned: [[0, 0, 1], { up: -1 }, [0, -1, 0], { look: -0.7, right: 0.7 }], size: 0.032,
    text: 'De Mars Reconnaissance Orbiter fotografeert Mars zo scherp dat je de Marswagentjes ziet staan. Hij stuurt ook hun berichten door naar de aarde.', facts: [['Vertrokken', '12 augustus 2005'], ['Bij Mars sinds', 'Maart 2006'], ['Hoogte', 'Ongeveer 300 km']], note: LIVE },
  { id: 'Juno', short: 'Juno', name: 'Juno', model: 'juno', at: 'Jupiter', away: 1.75, over: { aside: 0.45, lift: 0.3 }, turned: [[0, 1, 0], { sun: 1, look: -0.5 }, [1, 0, 0], { right: 0.9, pole: 0.4 }], size: 0.17, room: 1.15, middle: [-0.2, 0, 0],
    text: 'Scheert over de polen van Jupiter en meet wat er onder de wolken zit. Zo ver van de zon heeft hij drie enorme vleugels met zonnepanelen nodig.', facts: [['Vertrokken', '5 augustus 2011'], ['Bij Jupiter sinds', 'Juli 2016']], note: LIVE },
  { id: 'Cassini', short: 'Cassini', name: 'Cassini', model: 'cassini', at: 'Saturn', away: 2.3, turned: [[0, 1, 0], { sun: 1 }, [0, 0, 1], { right: 0.9, pole: 0.4 }], size: 0.17, middle: [0, 0.1, 0.35], shield: { towards: [0, 1, 0], from: [0, 0.4, 0.49], wide: 0.22 },
    text: 'Draaide dertien jaar rond Saturnus. Toen in 2017 de brandstof op was, dook hij de planeet in, zodat hij nooit op een van de manen kon neerstorten.', facts: [['Vertrokken', '15 oktober 1997'], ['Bij Saturnus', '2004 tot 2017'], ['Rondjes', '294'], ['Hoogte', '6,7 meter']], note: 'Hij bestaat niet meer: zo vloog hij hier tot 2017. Het model is veel te groot getekend. Model: NASA, aangepast.' },
  { id: 'Voyager2', short: 'Voyager 2', name: 'Voyager 2', model: 'voyager', size: 0.37, middle: [0, -0.38, -0.4], shield: DISH,
    text: 'De enige die ooit langs Uranus en Neptunus vloog. Hij vertrok twee weken eerder dan Voyager 1, maar nam een langere weg.', facts: [['Vertrokken', '20 augustus 1977'], ['Snelheid', '55.000 km per uur']], note: FAR },
  { id: 'Voyager1', short: 'Voyager 1', name: 'Voyager 1', model: 'voyager', size: 0.37, middle: [0, -0.38, -0.4], shield: DISH,
    text: 'Het verste dat mensen ooit hebben weggestuurd. Hij kwam langs Jupiter en Saturnus en vliegt sindsdien rechtdoor. Op zijn zij zit een gouden plaat met geluiden en beelden van de aarde.', facts: [['Vertrokken', '5 september 1977'], ['Snelheid', '61.000 km per uur']], note: FAR }
];
export const craftOf = (id: string | null) => CRAFT.find((c) => c.id === id);

const SMALL = import.meta.glob<string>('./craft/small/*.webp', { eager: true, query: '?url', import: 'default' });
export const portraitOf = (c: Craft) => SMALL[`./craft/small/${c.model}.webp`]!;
