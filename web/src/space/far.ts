/** Far beyond the solar system: nebulae, a group of stars and galaxies, each in its real place in the sky. */
export interface Far {
  id: string;
  /** In the row of small pictures. */
  short: string;
  name: string;
  text: string;
  facts: [string, string][];
  /** Who made the picture, and under which licence when it asks for that. */
  credit: string;
  /** Right ascension and declination of what it is about, and how much of the sky to show, all in degrees. */
  aim: [number, number];
  wide: number;
  /** Turned so that the sharpest picture stands upright. */
  upright?: boolean;
  /** From wide to sharp. Each next one lies on top, in its own place. */
  layers: Layer[];
}
/** A picture, and where its corners are in the sky: bottom left, bottom right, top right and top left. */
export interface Layer { map: string; corners: [number, number][] }

/** From near to far, with the nebulae first. */
export const FAR: Far[] = [
  { id: 'orion', short: 'Orion', name: 'Orionnevel', text: 'Hier worden nu sterren geboren. Met het blote oog zie je onder de gordel van Orion alleen een wazig vlekje.', facts: [['Afstand', '1.300 lichtjaar'], ['Aan de hemel', '2 volle manen breed'], ['Te zien met', 'Blote oog']], credit: 'NASA, ESA, M. Robberto (Space Telescope Science Institute/ESA) and the Hubble Space Telescope Orion Treasury Project Team, CC BY 4.0. Eromheen: HG731GZ, CC BY 3.0', aim: [83.7905, -5.414], wide: 0.5,
    layers: [{ map: 'orion', corners: [[86.083, -7.122], [82.8645, -7.5215], [82.4686, -4.3286], [85.6746, -3.9321]] }, { map: 'orion-hubble', corners: [[84.04191, -5.66423], [83.53917, -5.66423], [83.53917, -5.16373], [84.04191, -5.16373]] }] },
  { id: 'horsehead', upright: true, short: 'Paardenkop', name: 'Paardenkopnevel', text: 'Een kleine wolk donker stof hangt voor het rode licht, in de vorm van een paardenkop.', facts: [['Afstand', '1.400 lichtjaar'], ['Aan de hemel', '1/4 volle maan'], ['Te zien met', 'Grote telescoop']], credit: 'T. A. Rector (NOIRLab/NSF/AURA) and Hubble Heritage Team (STScI/AURA/NASA), CC BY 4.0. Eromheen: Manuel Peitsch, CC BY 4.0', aim: [85.27, -2.46], wide: 0.62,
    layers: [{ map: 'horsehead', corners: [[85.9484, -3.7416], [83.5078, -3.7871], [83.4671, -1.3472], [85.9007, -1.3064]] }, { map: 'horsehead-sharp', corners: [[85.7224, -2.0131], [85.7171, -2.9561], [84.757, -2.9503], [84.763, -2.0073]] }] },
  { id: 'rosette', short: 'Rosette', name: 'Rosettenevel', text: 'De jonge sterren in het midden blazen een gat in de wolk waaruit ze zijn ontstaan.', facts: [['Afstand', '5.000 lichtjaar'], ['Aan de hemel', 'Ruim 2 volle manen'], ['Te zien met', 'Telescoop']], credit: 'CTIO/NOIRLab/DOE/NSF/AURA, beeldbewerking T. A. Rector, D. de Martin en M. Zamani, CC BY 4.0', aim: [98.0, 4.95], wide: 1.3,
    layers: [{ map: 'rosette-sharp', corners: [[98.8375, 4.2457], [97.2541, 4.2454], [97.2523, 5.5888], [98.8389, 5.5891]] }] },
  { id: 'veil', short: 'Sluier', name: 'Sluiernevel', text: 'De resten van een ster die duizenden jaren geleden ontplofte. De flarden vliegen nog steeds uit elkaar.', facts: [['Afstand', '2.400 lichtjaar'], ['Aan de hemel', '6 volle manen breed'], ['Te zien met', 'Telescoop']], credit: 'Jose Mtanous', aim: [313.0, 30.7], wide: 3.0,
    layers: [{ map: 'veil', corners: [[315.8752, 29.5222], [311.7748, 28.1769], [310.11, 31.7295], [314.3417, 33.1323]] }] },
  { id: 'crab', short: 'Krab', name: 'Krabnevel', text: 'In 1054 zagen sterrenkundigen in China deze ster ontploffen. Wat ervan over is, draait in het midden dertig keer per seconde rond.', facts: [['Afstand', '6.500 lichtjaar'], ['Aan de hemel', '1/5 volle maan'], ['Te zien met', 'Telescoop']], credit: 'NASA, ESA and Allison Loll/Jeff Hester (Arizona State University). Acknowledgement: Davide De Martin (ESA/Hubble), CC BY 4.0', aim: [83.6355, 22.0152], wide: 0.105,
    layers: [{ map: 'crab', corners: [[83.69316, 21.96183], [83.57792, 21.96183], [83.57792, 22.06866], [83.69316, 22.06866]] }] },
  { id: 'ring', short: 'Ring', name: 'Ringnevel', text: 'Gas dat een stervende ster van zich af heeft geblazen. Het stipje in het midden is wat er van die ster over is.', facts: [['Afstand', '2.500 lichtjaar'], ['Aan de hemel', '1/20 volle maan'], ['Te zien met', 'Telescoop']], credit: 'NASA, ESA, and C. Robert O’Dell (Vanderbilt University), CC BY 4.0', aim: [283.3967, 33.0289], wide: 0.031,
    layers: [{ map: 'ring', corners: [[283.42138, 33.01534], [283.3805, 33.00824], [283.37204, 33.04251], [283.41292, 33.04961]] }] },
  { id: 'helix', short: 'Helix', name: 'Helixnevel', text: 'Een ster zoals de zon heeft aan het eind van zijn leven zijn buitenste lagen weggeblazen.', facts: [['Afstand', '650 lichtjaar'], ['Aan de hemel', '1/2 volle maan'], ['Te zien met', 'Telescoop']], credit: 'ESO, CC BY 4.0', aim: [337.4107, -20.8372], wide: 0.38,
    layers: [{ map: 'helix', corners: [[337.66095, -21.05293], [337.16127, -21.05375], [337.16046, -20.62141], [337.66015, -20.6206]] }] },
  { id: 'eagle', short: 'Adelaar', name: 'Adelaarsnevel', text: 'Een wolk waarin sterren ontstaan. De donkere vingers in het midden zijn de Zuilen van de Schepping.', facts: [['Afstand', '6.000 lichtjaar'], ['Aan de hemel', '1 volle maan breed'], ['Te zien met', 'Telescoop']], credit: 'Sun Gang, CC BY-SA 3.0', aim: [274.72, -13.8], wide: 0.95,
    layers: [{ map: 'eagle', corners: [[275.6711, -14.2988], [274.2266, -14.7144], [273.803, -13.3131], [275.2407, -12.8992]] }] },
  { id: 'pillars', upright: true, short: 'Zuilen', name: 'Zuilen van de Schepping', text: 'Torens van gas en stof van een paar lichtjaar hoog. Het felle licht van jonge sterren slijt ze langzaam weg.', facts: [['Afstand', '6.000 lichtjaar'], ['Aan de hemel', '1/7 volle maan'], ['Te zien met', 'Grote telescoop']], credit: 'NASA, ESA/Hubble and the Hubble Heritage Team, CC BY 4.0. Eromheen: Sun Gang, CC BY-SA 3.0', aim: [274.7197, -13.8394], wide: 0.07,
    layers: [{ map: 'eagle', corners: [[275.6711, -14.2988], [274.2266, -14.7144], [273.803, -13.3131], [275.2407, -12.8992]] }, { map: 'pillars', corners: [[274.77475, -13.85], [274.71105, -13.89331], [274.66458, -13.82887], [274.72828, -13.78556]] }] },
  { id: 'carina', upright: true, short: 'Carina', name: 'Carinanevel', text: 'Een van de eerste foto’s van de ruimtetelescoop Roman, uit december 2026. In het midden hebben jonge sterren een bel in het gas geblazen. De foto is van infrarood licht, met kleuren die erbij zijn gekozen.', facts: [['Afstand', '7.600 lichtjaar'], ['Dit stuk', 'Ruim 2 volle manen breed'], ['Te zien vanaf', 'Zuidelijk halfrond']], credit: 'NASA, STScI, Caltech/IPAC, beeldbewerking J. DePasquale, A. Pagan, R. Hurt, D. Fadda en M. Rizzo', aim: [159.45, -58.62], wide: 0.85,
    layers: [{ map: 'carina', corners: [[158.9525, -59.2376], [158.5689, -58.0578], [160.1395, -57.9094], [160.5749, -59.084]] }] },
  { id: 'pleiades', short: 'Plejaden', name: 'Plejaden', text: 'Een groep jonge sterren, geen nevel. Het blauwe waas is stof waar ze nu langs trekken.', facts: [['Afstand', '440 lichtjaar'], ['Aan de hemel', 'Bijna 4 volle manen'], ['Te zien met', 'Blote oog']], credit: 'NOIRLab/NSF/AURA/T. A. Rector, Richard Cool and WIYN, CC BY 4.0. Eromheen: HG731GZ, CC BY 3.0', aim: [56.6, 24.13], wide: 0.95,
    layers: [{ map: 'pleiades', corners: [[57.8101, 23.9301], [56.4627, 23.0651], [55.5068, 24.2933], [56.8609, 25.1672]] }, { map: 'pleiades-sharp', corners: [[56.118, 23.5327], [56.1295, 24.6771], [57.0487, 24.6667], [57.0291, 23.5224]] }] },
  { id: 'andromeda', short: 'Andromeda', name: 'Andromedastelsel', text: 'Het dichtstbijzijnde grote sterrenstelsel. Het licht dat je nu ziet, vertrok 2,5 miljoen jaar geleden.', facts: [['Afstand', '2,5 miljoen lichtjaar'], ['Aan de hemel', '6 volle manen breed'], ['Te zien met', 'Blote oog']], credit: 'T. A. Rector and B. A. Wolpa/NOIRLab/NSF/AURA, CC BY 4.0. Kleur en omgeving: LEE ang HG731GZ, CC BY 3.0', aim: [10.68, 41.2], wide: 1.7,
    layers: [{ map: 'andromeda', corners: [[12.6537, 39.8284], [8.9795, 39.6673], [8.6791, 42.4868], [12.5152, 42.6567]] }, { map: 'andromeda-sharp', corners: [[11.3275, 40.7917], [10.0551, 40.7953], [10.0502, 41.7724], [11.342, 41.7688]] }] },
  { id: 'triangulum', short: 'Driehoek', name: 'Driehoekstelsel', text: 'Een kleinere buur van de Melkweg en Andromeda. Alleen op een heel donkere plek is hij net te zien.', facts: [['Afstand', '2,7 miljoen lichtjaar'], ['Aan de hemel', '2 volle manen breed'], ['Te zien met', 'Verrekijker']], credit: 'HG731GZ, CC BY 3.0', aim: [23.47, 30.66], wide: 1.0,
    layers: [{ map: 'triangulum', corners: [[24.5389, 30.5842], [23.3977, 29.7536], [22.426, 30.7322], [23.5697, 31.5705]] }] },
  { id: 'bode', short: 'Bode', name: 'Stelsel van Bode', text: 'Een spiraal met twee sierlijke armen, boven de Steelpan. In Nederland gaat hij nooit onder.', facts: [['Afstand', '12 miljoen lichtjaar'], ['Aan de hemel', 'Bijna 1 volle maan'], ['Te zien met', 'Verrekijker']], credit: 'Kees Scherer', aim: [148.89, 69.06], wide: 0.44,
    layers: [{ map: 'bode', corners: [[149.5567, 68.8259], [148.2393, 68.8276], [148.2298, 69.3029], [149.5748, 69.3014]] }] },
  { id: 'needle', short: 'Naald', name: 'Naaldstelsel', text: 'Een spiraal zoals de Melkweg, maar precies van opzij gezien. De donkere streep is stof.', facts: [['Afstand', '40 miljoen lichtjaar'], ['Aan de hemel', '1/2 volle maan'], ['Te zien met', 'Telescoop']], credit: 'Ken Crawford', aim: [189.06, 25.98], wide: 0.3,
    layers: [{ map: 'needle', corners: [[189.2138, 25.8117], [188.8672, 25.8117], [188.8672, 26.1233], [189.2138, 26.1233]] }] }
];

const LARGE = import.meta.glob<string>('./far/*.webp', { eager: true, query: '?url', import: 'default' }), SMALL = import.meta.glob<string>('./far/small/*.webp', { eager: true, query: '?url', import: 'default' });
/** The large picture is only fetched for the one you choose. */
export const largeOf = (map: string) => LARGE[`./far/${map}.webp`]!;
export const smallOf = (id: string) => SMALL[`./far/small/${id}.webp`]!;
