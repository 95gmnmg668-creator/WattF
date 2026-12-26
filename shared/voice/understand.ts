import type { Kind } from '../types.ts';

/** How much comfort someone wants to give up. The vague words of daily life all land on this one scale. */
export type Level = 'comfort' | 'zuinig' | 'streng';
export type Day = 'today' | 'tomorrow';
/** Kinds of day someone can have a favourite level for. */
export type DayKind = 'peak' | 'sun' | 'plain';

export type Meaning =
  | { intent: 'switch'; on: boolean; kinds: Kind[]; rooms: string[]; except: string[]; delay: number | null; /** Places that were named but that WattF does not know. */ strange?: string[] }
  | { intent: 'level'; level: Level }
  | { intent: 'prefer'; days: DayKind[]; level: Level }
  | { intent: 'when'; kinds: Kind[]; now: boolean }
  | { intent: 'cost'; span: 'now' | 'day' | 'rate' | 'use' | 'saved' }
  | { intent: 'forecast'; day: Day | null; about: 'all' | 'price' | 'weather' }
  | { intent: 'jacket'; day: Day | null }
  | { intent: 'today' | 'setup' | 'status' | 'why' | 'yes' | 'no' | 'help' }
  | { intent: 'unsure'; reason: 'negation' | 'unknown' | 'other' | 'unfamiliar' | 'dimming' | 'far' | 'elsewhere' | 'later' };

export const DEVICES: [Kind, RegExp][] = [
  ['lights', /\b(?!wellicht|zonlicht|daglicht|maanlicht|verlicht\b)\w*(licht(en|je|jes)?|lamp(en|je|jes)?|verlichting)\b/],
  ['dishwasher', /\b(vaatwasser|afwasmachine|vaatwasmachine|afwas|vaat)\b/],
  ['dryer', /\b(droger|wasdroger|droogtrommel|drogen)\b/],
  ['washer', /\b(wasmachine|wasje|(de|een|mijn|onze|n) was|(?<!(auto|handen|haar|ramen) )wassen)\b|\bwas (nu |straks |zo |vanavond |vannacht |morgen )?(aan|doen|draaien|erin)\b/],
  ['boiler', /\b(boiler|warm water|douchewater)\b/],
  ['heatpump', /\b(warmtepomp|verwarming|kachel|thermostaat)\b/],
  ['airco', /\b(airco'?s?|airconditioning)\b/],
  ['solar', /\b(zonnepanelen|panelen|omvormer)\b/],
  ['airfryer', /\b(airfryer|frituur)\b/],
  ['syncbox', /\b(sync ?box)\b/],
  ['mediaplayer', /\b(apple tv)\b/],
  ['tv', /\b(tv'?s?|televisies?|teevee)\b/],
  ['console', /\b(playstation|ps ?5|spelcomputer)\b/],
  ['computer', /\b(pc|computer|gamecomputer|gamingcomputer)\b/]
];

const NUMBERS: Record<string, number> = { een: 1, twee: 2, drie: 3, vier: 4, vijf: 5, tien: 10, vijftien: 15, kwartier: 15, twintig: 20, dertig: 30 };

/**
 * Lower case, no punctuation, no wake words and no politeness. Speech recognition does not know the
 * name WattF and writes "wat f" or "watt f".
 */
export function clean(text: string): string {
  let s = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  for (let before = ''; before !== s;) {
    before = s;
    s = s.replace(/^(he+y?|hoi|hallo|oke|ok|zeg|nou|dus|eh|uh|euh)\b ?/, '').replace(/^(watt?[ -]?(f|ef|eff)|wattef+)\b ?/, '').trim();
  }
  return s.replace(/\b(alsjeblieft|alstublieft|graag|a?ub|eventjes|even|maar eens)\b/g, ' ').replace(/\s+/g, ' ').trim();
}

function devicesIn(s: string): Kind[] {
  // "apple tv" is not a television
  const rest = s.replace(/\bapple tv\b/g, '');
  return DEVICES.filter(([kind, re]) => re.test(kind === 'mediaplayer' ? s : rest)).map(([kind]) => kind);
}

function delayIn(s: string): number | null {
  const m = /\bover (?:een )?(\d+|[a-z]+) ?(minuten|minuut|min|uur|uren)?\b/.exec(s);
  if (!m) return null;
  if (m[1] === 'half') return 30;
  const n = Number(m[1]) || NUMBERS[m[1]!];
  if (!n || (!m[2] && m[1] !== 'kwartier')) return null;
  return /^u/.test(m[2] ?? '') ? n * 60 : n;
}

/** Clearly about something else than the house. These sentences are never sent to a language model. */
const OTHER = /\b(alarm|wekkers?|herinner|herinnering(en)?|agenda|kalender|afspra(ak|ken)|vergadering(en)?|e ?mails?|mailtje|radio|muziek|liedje|nummers?|playlist|afspeellijst|podcasts?|audioboek|luisterboek|geluid|volume|luidsprekers?|aande(el|len)|beurskoers|koers|dollars?|nieuws|restaurants?|recept(en)?|trein|treinkaartje|taxi|verkeer|lijst|lijstje|film|films|bioscoop|datum|feestdag|verjaardag|facebook|twitter|benzine|douchen|koken|stofzuigen|strijken|wifi|internet|hoe laat is het|(welke|wat voor) dag is het)\b/;
const DIMMING = /\b(dim|dimmen|dimt|gedimd|feller|zachter|helderder|helderheid|intensiteit|kleur(en)?|kleurtje|procent|hoger|lager|(rood|rode|blauw|blauwe|groen|groene|paars|roze|geel|gele|oranje) (licht|lichten|lampen))\b/;
/** Beyond what WattF can look ahead: prices and weather reach until tomorrow. */
const FAR = /\b(overmorgen|weekend|(deze|volgende|komende|hele) (week|maand)|\w*daagse|(maan|dins|woens|donder|vrij|zater|zon)dag|gisteren|eergisteren)\b/;
const PLACES = /\b(woonkamer|huiskamer|zitkamer|keuken|slaapkamer|badkamer|douche|eetkamer|kinderkamer|babykamer|logeerkamer|werkkamer|studeerkamer|speelkamer|kantoor|gang|hal|overloop|trap|zolder|kelder|garage|schuur|tuin|balkon|terras|toilet|wc|bijkeuken|berging|boven|beneden|buiten|hier|(deze|de) kamer|(linker|rechter) ?(kant|zijde))\b/g;

/** Rooms WattF knows, and places it does not. Someone who names a place never means the whole house. */
function placesIn(s: string, rooms: string[]): { known: string[]; strange: string[] } {
  let rest = s;
  const known: string[] = [], strange = new Set<string>();
  for (const r of rooms) {
    const re = new RegExp(`\\b${clean(r).replace(/[^a-z0-9 ]/g, '.')}(?=\\b|lamp|licht|verlichting)`, 'g');
    if (re.test(rest)) { known.push(r); rest = rest.replace(re, ' '); }
  }
  for (const m of rest.matchAll(PLACES)) strange.add(m[0]);
  // "bedlamp" and "tafellamp" are one lamp, not all of them
  for (const m of rest.matchAll(/\b(?!ver)(\w{3,}?)(?:lamp(?:en|je|jes)?|licht(?:en|je|jes)?|verlichting)\b/g)) strange.add(m[0]);
  for (const m of rest.matchAll(/\b(?:in|op|bij|naast|van) (?:de|het|mijn|onze|m n) (\w+)/g)) if (!/^(huis|hele|woning|nacht|avond|ochtend|middag|piek|zon|licht|lichten|lampen|lamp|verlichting|tv|televisie|stroom)$/.test(m[1]!)) strange.add(m[1]!);
  return { known, strange: [...strange] };
}

function daysIn(s: string): DayKind[] {
  const days: DayKind[] = [];
  if (/\b(dure|koude|mistige) dag(en)?\b|\bals (het|stroom|de stroom) duur is\b/.test(s)) days.push('peak');
  if (/\b(zonnige) dag(en)?\b|\bals de zon schijnt\b/.test(s)) days.push('sun');
  if (/\b(gewone|normale|andere) dag(en)?\b/.test(s)) days.push('plain');
  return days;
}

const ORDER = /^(ik wil|doe|zet|maak|knip|gooi|schakel|draai|start|mag|mogen|kun|kan|zou|wil|alle|alles|al|de|het|over|overal|in|ik ga|we gaan|welterusten|niet|licht(en)?|lamp(en)?|verlichting|tv|televisie|airco|vaatwasser|droger|was|wasmachine|boiler|verwarming|airfryer|playstation)\b/;

/** What someone means. `rooms` are the room names WattF knows. Fixed rules, so the same sentence always means the same. */
export function understand(text: string, rooms: string[] = []): Meaning {
  const s = clean(text), has = (re: RegExp) => re.test(s);
  if (!s) return { intent: 'unsure', reason: 'unknown' };
  if (has(/^(ja|jawel|doe|prima|goed|is goed|akkoord|zeker|yes)( ja| doe| maar| dat| hoor| prima| goed)*$/)) return { intent: 'yes' };
  if (has(/^(nee )?(nee|laat maar|hoeft niet|stop|annuleer|toch niet|niet doen)( maar| hoor| dank je| bedankt| zitten)*$/)) return { intent: 'no' };
  if (has(/^(waarom|hoezo|hoe kom je daarbij|waarom dan)( dat| dan| eigenlijk| zo)*$/) || has(/^waarom (zeg|denk|wacht|moet|zou|raad)\b/)) return { intent: 'why' };
  if (has(/^(help|wat kun je|wat kan je|wat kan ik (je )?(vragen|zeggen))\b/)) return { intent: 'help' };

  // left out on purpose, so a language model should not guess at it either
  if (has(/\b(balans|evenwicht)\b/)) return { intent: 'unsure', reason: 'unfamiliar' };
  if (!devicesIn(s).length && has(OTHER)) return { intent: 'unsure', reason: 'other' };

  const [main = s, exception = ''] = s.split(/\b(?:behalve|maar niet|uitgezonderd)\b/);
  const everything = /\b(alles|de boel) uit\b(?! (de|het|mijn|onze|agenda))/.test(main) || /\bik ga (slapen|naar bed)\b/.test(main), place = placesIn(main, rooms), except = placesIn(exception, rooms).known;
  // "doe de keuken uit" is about its light
  const spot = !devicesIn(main).length && /^(doe|zet|schakel|knip|gooi) (de|het|mijn|deze) \w+( kamer| [a-z])? (uit|aan)$/.test(main) && place.known.length + place.strange.length > 0;
  const found: Kind[] = spot ? ['lights'] : devicesIn(main);
  // "alles uit" is for leaving or going to bed: only what is safe to switch off at any moment
  const kinds: Kind[] = found.length ? found : everything ? ['lights', 'tv', 'syncbox'] : [];
  const off = /\b(uit|uitzetten|uitdoen|uitschakelen|uitschakelt|uitdoet|uitzet|uitgeschakeld|doof|dicht|af|zwart)\b/.test(main), on = /^schakel\b.*\bin$/.test(main) || /\b(aan|aanzetten|aandoen|aanzet|aandoe|inschakelen|start|starten|draaien|opzetten)\b/.test(main);
  const where = { rooms: place.known, except, delay: delayIn(main), ...(place.strange.length ? { strange: place.strange } : {}) };
  const request = has(/^(kun|kan|zou|wil) je\b(?!.*\b(vertellen|zeggen|weten)\b)/) || has(/^(mag|kan|kun|mogen|kunnen) (het|de|alle) (licht(en)?|lamp(en)?|verlichting|tv)\b.*\b(uit|aan)\b/);
  const asks = !request && has(/^(kan|kun|mag|moet|zal|wanneer|hoe|hoeveel|waar|is|wat|welke?|staat|staan|zijn|brandt|branden|heb|hebben|krijgen|komt|gaat|wordt|blijft|heeft|was|loopt|draait|wil je)\b/);

  if (found.includes('lights') && has(DIMMING)) return { intent: 'unsure', reason: 'dimming' };
  if (has(/^(staat|staan|is|zijn|brandt|branden|welke?|heb|hebben)\b.*\b(aan|uit|klaar|branden)\b(?! (de|het|een|mijn))/) || has(/\bwat (staat|is) er( nog)? (allemaal )?aan\b(?! (de|het))/) || has(/^draait\b/)) return { intent: 'status' };
  const appliance = kinds.some((k) => ['washer', 'dryer', 'dishwasher', 'boiler'].includes(k));
  // any question about an appliance is a question about its moment
  if ((appliance && asks) || (kinds.length && has(/\b(wanneer|hoe laat)\b/))) {
    return { intent: 'when', kinds, now: !has(/\b(wanneer|hoe laat|beste (moment|tijd))\b/) };
  }
  if (everything && !found.length && !asks) return { intent: 'switch', on: false, kinds, ...where };
  // only sentences that start like an order; anything else could be a question or a remark
  // "slaapkamer licht uit": the place comes first instead of a verb
  const short = /\b(uit|aan)$/.test(main) && [...place.known.map(clean), ...place.strange].some((x) => main.startsWith(x));
  if (kinds.length && (off || on) && !asks && !/^pas\b/.test(main) && (request || short || ORDER.test(main))) {
    // "niet uit" must never become "uit"
    if (/\b(niet|geen|nooit)\b/.test(main)) return { intent: 'unsure', reason: 'negation' };
    // a moment that is not understood must not become "now"
    if (has(/\b(straks|vanavond|vannacht|vanmiddag|morgen|wanneer|zodra|als (ik|we|het|iedereen))\b|\bom (half |kwart (voor|over) )?(\d+|een|twee|drie|vier|vijf|zes|zeven|acht|negen|tien|elf|twaalf)\b/) && !kinds.some((k) => ['washer', 'dryer', 'boiler'].includes(k))) return { intent: 'unsure', reason: 'later' };
    if (off !== on) return { intent: 'switch', on, kinds, ...where };
  }
  if (has(/^(wat is|hoe hoog is|wat kost)\b.*\b(tarief|stroomprijs|prijs|kilowattuur|kwh)\b/) && !has(/\b(morgen|vanavond|vannacht|straks|vanmiddag)\b/)) return { intent: 'cost', span: 'rate' };
  if (asks && has(/\bbespaard\b/)) return { intent: 'cost', span: 'saved' };
  if (asks && has(/^hoeveel (stroom |energie )?(verbruik|verbruiken|gebruik|gebruiken) (we|wij|ik)( er)?( nu| op dit moment)*$/)) return { intent: 'cost', span: 'use' };
  if (/^(is (het|stroom|de stroom) nu (duur|goedkoop)|hoe duur is (het|stroom|de stroom)( nu)?)$/.test(s) || (asks && has(/\bverdien(en)?\b/)) || has(/\bteller\b/)) return { intent: 'cost', span: 'now' };
  if (asks && !has(/\bmorgen\b/) && has(/\b(kost|kosten|betaal|betalen|betaalt|kwijt|verbruik|verbruiken|verbruikt|gebruik|gebruiken)\b/)) return { intent: 'cost', span: has(/\b(vandaag|dag|totaal|vanavond)\b/) ? 'day' : 'now' };
  if (has(/\b(klaar (voor|zetten)|instellen|in te stellen|stel ik|stand is|stel het huis|instelling(en)?|(voorkeurs)?programma'?s?|zet .* klaar|klaarzetten|klaar te zetten)\b/)) return { intent: 'setup' };

  const day: Day | null = has(/\b(morgen|morgenochtend|morgenavond)\b/) ? 'tomorrow' : has(/\b(vandaag|vanavond|vannacht|vanmiddag|straks)\b/) ? 'today' : null;
  const ahead = (about: 'price' | 'weather' | 'all'): Meaning => {
    if (has(FAR)) return { intent: 'unsure', reason: 'far' };
    if (about === 'weather' && has(/\bin (?!(de|het|huis|mijn|onze|een|deze|dit|nederland)\b)[a-z]{3,}/)) return { intent: 'unsure', reason: 'elsewhere' };
    return { intent: 'forecast', day, about };
  };
  const thrifty = has(/\b(zuinig(er)?|zuinige|bespaar|bespaart|besparen|besparing|goedkoop|goedkoper|spaarstand|op de (kosten|centen|kleintjes)|minder (uitgeven|betalen|verbruiken|gebruiken)|(verbruik|gebruik)\b.*\bminder)\b/);
  // "weer" alone usually means "again"
  const sky = !kinds.length && !has(/\b(oven|koelkast|vriezer|water)\b/) && (has(/^weer$|\bweer (in|op|voor|vandaag|morgen|deze|vanavond|buiten)\b|\b(weers\w+|huidige? weer|(slecht|mooi|lekker) weer|onweer\w*|temperatuur|regent|sneeuwt|vriest|stormt|bewolkt|regenachtig|winderig|buien|paraplu)\b/) || has(/\bhoeveel graden\b/));
  if (!kinds.length && has(/\b(\w*jas(je)?|trui)\b|\bwat (moet|zal|kan|trek|doe) (ik|je|we) (vandaag |morgen |nu )?aan(trekken|doen)?\b/)) {
    const m = ahead('weather');
    return m.intent === 'forecast' ? { intent: 'jacket', day } : m;
  }
  if (sky) return ahead('weather');
  if (has(/\b(tips?|raad je|advies|aanraden)\b/) || has(/\b(verstandig|iets slims)\b/) || (asks && has(/\b(doen|leven|letten|rekening|bespaar ik|moet ik|kan ik)\b/) && (thrifty || day === 'today' || has(/\b(slim|handig|nu)\b/)))) return { intent: 'today' };
  if (asks && has(/\b(tarie(f|ven)|prij(s|zen)|stroomprij(s|zen)|duur|dure|duurder|goedkoop|goedkoper|goedkoopst|duurst|piek)\b/) || (asks && day === 'tomorrow' && has(/\bkost\b/))) return ahead('price');
  if (has(/\b(het weer|weerbericht|wat voor weer)\b/) || (asks && has(/\b(zon|zonnig|mist|mistig|koud|warm|wind|regen|regenen|vriezen|sneeuw|sneeuwen)\b/))) return ahead('weather');
  if (has(/\b(wat voor dag|voorspelling(en)?|verwachting(en)?|vooruitzicht(en)?)\b/) || has(/^(hoe (ziet|zien|wordt|gaat)|wat (wordt|gaat)|wordt)\b.*\b(dag|vandaag|morgen|wordt|worden)\b/)) return ahead('all');

  // "op dure dagen altijd zo zuinig mogelijk"
  const days = daysIn(s), usual = has(/\b(voortaan|altijd|standaard|elke|iedere|steeds)\b/) || days.length > 0;
  const prefer = (level: Level): Meaning => (usual ? { intent: 'prefer', days: days.length ? days : ['peak', 'sun', 'plain'], level } : { intent: 'level', level });
  if (/\b(niet|geen|nooit)\b/.test(main) && thrifty) return { intent: 'unsure', reason: 'negation' };
  if (has(/\b(zo|heel|extra|super|echt|maximaal|flink) (zuinig|goedkoop|besparen)\b/) || has(/\bzo ?(min|veel) mogelijk\b/)) return prefer('streng');
  if (thrifty && s.split(' ').length <= 12 && (!has(/\bgoedkoper?\b/) || has(/\b(stroom|energie|huis|hou|houd|doe|zet|maak|leven|wonen|het)\b/))) return prefer('zuinig');
  if (has(/\b(comfort|comfortabel|comfortabeler|behaaglijk|lekker warm|warmer)\b/) || has(/\bik heb het (een beetje )?koud\b/)) return prefer('comfort');
  // "het is hier donker" asks for light, not for less of it
  if (!asks && has(/^maak\b.*\bdonker\b|\bdonker (maken|worden)\b|\bmag (het )?donker\b/)) return { intent: 'switch', on: false, kinds: ['lights'], ...where };
  return { intent: 'unsure', reason: 'unknown' };
}
