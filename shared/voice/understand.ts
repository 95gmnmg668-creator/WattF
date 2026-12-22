import type { Kind } from '../types.ts';

/** How much comfort someone wants to give up. The vague words of daily life all land on this one scale. */
export type Level = 'comfort' | 'balans' | 'zuinig' | 'streng';
export type Day = 'today' | 'tomorrow';

export type Meaning =
  | { intent: 'switch'; on: boolean; kinds: Kind[]; rooms: string[]; except: string[]; delay: number | null }
  | { intent: 'level'; level: Level }
  | { intent: 'when'; kinds: Kind[]; now: boolean }
  | { intent: 'cost'; span: 'now' | 'day' }
  | { intent: 'forecast'; day: Day | null; about: 'all' | 'price' | 'weather' }
  | { intent: 'today' | 'setup' | 'status' | 'why' | 'yes' | 'no' | 'help' }
  | { intent: 'unsure'; reason: 'negation' | 'unknown' };

export const DEVICES: [Kind, RegExp][] = [
  ['lights', /\b(licht(en|je|jes)?|lamp(en|je|jes)?|verlichting)\b/],
  ['dishwasher', /\b(vaatwasser|afwasmachine|vaatwasmachine|afwas|vaat)\b/],
  ['dryer', /\b(droger|wasdroger|droogtrommel|drogen)\b/],
  ['washer', /\b(wasmachine|was|wasje|wassen)\b/],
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

const ORDER = /^(doe|zet|maak|knip|gooi|schakel|draai|start|mag|mogen|kun|kan|zou|wil|alle|alles|al|de|het|over|overal|in|ik ga|we gaan|welterusten|niet|licht(en)?|lamp(en)?|verlichting|tv|televisie|airco|vaatwasser|droger|was|wasmachine|boiler|verwarming|airfryer|playstation)\b/;

/** What someone means. `rooms` are the room names WattF knows. Fixed rules, so the same sentence always means the same. */
export function understand(text: string, rooms: string[] = []): Meaning {
  const s = clean(text), has = (re: RegExp) => re.test(s);
  if (!s) return { intent: 'unsure', reason: 'unknown' };
  if (has(/^(ja|jawel|doe|prima|goed|is goed|akkoord|zeker|yes)( ja| doe| maar| dat| hoor| prima| goed)*$/)) return { intent: 'yes' };
  if (has(/^(nee )?(nee|laat maar|hoeft niet|stop|annuleer|toch niet|niet doen)( maar| hoor| dank je| bedankt| zitten)*$/)) return { intent: 'no' };
  if (has(/^(waarom|hoezo|hoe kom je daarbij|waarom dan)( dat| dan| eigenlijk| zo)*$/) || has(/^waarom (zeg|denk|wacht|moet|zou|raad)\b/)) return { intent: 'why' };
  if (has(/^(help|wat kun je|wat kan je|wat kan ik (je )?(vragen|zeggen))\b/)) return { intent: 'help' };

  const [main = s, exception = ''] = s.split(/\b(?:behalve|maar niet|uitgezonderd)\b/);
  const everything = /\b(alles|de boel) uit\b/.test(main) || /\bik ga (slapen|naar bed)\b/.test(main), found = devicesIn(main);
  // "alles uit" is for leaving or going to bed: only what is safe to switch off at any moment
  const kinds: Kind[] = found.length ? found : everything ? ['lights', 'tv', 'syncbox'] : [], named = (part: string) => rooms.filter((r) => new RegExp(`\\b${clean(r).replace(/[^a-z0-9 ]/g, '.')}\\b`).test(part));
  const off = /\b(uit|uitzetten|uitdoen|uitschakelen|doof|dicht|af|zwart)\b/.test(main), on = /\b(aan|aanzetten|aandoen|aanzet|aandoe|inschakelen|start|starten|draaien|opzetten)\b/.test(main);
  const request = has(/^(kun|kan|zou|wil) je\b(?!.*\b(vertellen|zeggen|weten)\b)/) || has(/^(mag|kan|kun|mogen|kunnen) (het|de|alle) (licht(en)?|lamp(en)?|verlichting|tv)\b.*\b(uit|aan)\b/);
  const asks = !request && has(/^(kan|kun|mag|moet|zal|wanneer|hoe|hoeveel|waar|is|wat|welke?|staat|staan|zijn|brandt|branden|heb|hebben|krijgen|komt|gaat|wordt|blijft|heeft|was|loopt|draait|wil je)\b/);

  if (has(/^(staat|staan|is|zijn|brandt|branden|welke?|heb|hebben)\b.*\b(aan|uit|klaar|branden)\b/) || has(/\bwat (staat|is) er( nog)? (allemaal )?aan\b/) || has(/^draait\b/)) return { intent: 'status' };
  const appliance = kinds.some((k) => ['washer', 'dryer', 'dishwasher', 'boiler'].includes(k));
  // any question about an appliance is a question about its moment
  if ((appliance && asks) || (kinds.length && has(/\b(wanneer|hoe laat)\b/))) {
    return { intent: 'when', kinds, now: !has(/\b(wanneer|hoe laat|beste (moment|tijd))\b/) };
  }
  if (everything && !found.length && !asks) return { intent: 'switch', on: false, kinds, rooms: named(main), except: named(exception), delay: delayIn(main) };
  // only sentences that start like an order; anything else could be a question or a remark
  if (kinds.length && (off || on) && !asks && (request || ORDER.test(main))) {
    // "niet uit" must never become "uit"
    if (/\b(niet|geen|nooit)\b/.test(main)) return { intent: 'unsure', reason: 'negation' };
    if (off !== on) return { intent: 'switch', on, kinds, rooms: named(main), except: named(exception), delay: delayIn(main) };
  }
  if (/^(is (het|stroom|de stroom) nu (duur|goedkoop)|hoe duur is (het|stroom|de stroom)( nu)?)$/.test(s) || (asks && has(/\bverdien(en)?\b/)) || has(/\bteller\b/)) return { intent: 'cost', span: 'now' };
  if (asks && !has(/\bmorgen\b/) && has(/\b(kost|kosten|betaal|betalen|betaalt|kwijt|verbruik|verbruiken|verbruikt|gebruik|gebruiken)\b/)) return { intent: 'cost', span: has(/\b(vandaag|dag|totaal|vanavond)\b/) ? 'day' : 'now' };
  if (has(/\b(klaar (voor|zetten)|instellen|in te stellen|stel ik|stand is|stel het huis|instelling(en)?|(voorkeurs)?programma'?s?|zet .* klaar|klaarzetten|klaar te zetten)\b/)) return { intent: 'setup' };

  const day: Day | null = has(/\b(morgen|morgenochtend|morgenavond)\b/) ? 'tomorrow' : has(/\b(vandaag|vanavond|vannacht|vanmiddag|straks)\b/) ? 'today' : null;
  const thrifty = has(/\b(zuinig(er)?|zuinige|bespaar|bespaart|besparen|besparing|goedkoop|goedkoper|spaarstand|op de (kosten|centen|kleintjes)|minder (uitgeven|betalen|verbruiken|gebruiken)|(verbruik|gebruik)\b.*\bminder)\b/);
  if (has(/\b(tips?|raad je|advies|aanraden)\b/) || has(/\b(verstandig|iets slims)\b/) || (asks && has(/\b(doen|leven|letten|rekening|bespaar ik|moet ik|kan ik)\b/) && (thrifty || day === 'today' || has(/\b(slim|handig|nu)\b/)))) return { intent: 'today' };
  if (asks && has(/\b(tarie(f|ven)|prij(s|zen)|stroomprij(s|zen)|duur|dure|duurder|goedkoop|goedkoper|goedkoopst|piek)\b/) || (asks && day === 'tomorrow' && has(/\bkost\b/))) return { intent: 'forecast', day, about: 'price' };
  // "weer" alone usually means "again"
  if (has(/\b(het weer|weerbericht|wat voor weer)\b/) || (asks && has(/\b(zon|zonnig|mist|mistig|koud|warm|wind|regen|regenen|vriezen|sneeuw|sneeuwen)\b/))) return { intent: 'forecast', day, about: 'weather' };
  if (has(/\b(wat voor dag|voorspelling(en)?|verwachting(en)?|vooruitzicht(en)?)\b/) || (asks && has(/\b(ziet|wordt|is|dag wordt)\b.*\b(dag|vandaag|morgen|wordt)\b/))) return { intent: 'forecast', day, about: 'all' };

  if (has(/\b(balans|evenwicht)\b/) || has(/\bniet te (zuinig|duur|goedkoop)\b/)) return { intent: 'level', level: 'balans' };
  if (/\b(niet|geen|nooit)\b/.test(main) && thrifty) return { intent: 'unsure', reason: 'negation' };
  if (has(/\b(zo|heel|extra|super|echt|maximaal|flink) (zuinig|goedkoop|besparen)\b/) || has(/\bzo ?(min|veel) mogelijk\b/)) return { intent: 'level', level: 'streng' };
  if (thrifty) return { intent: 'level', level: 'zuinig' };
  if (has(/\b(comfort|comfortabel|comfortabeler|behaaglijk|lekker warm|warmer)\b/) || has(/\bik heb het (een beetje )?koud\b/)) return { intent: 'level', level: 'comfort' };
  if (has(/\b(normaal|gewone stand)\b/)) return { intent: 'level', level: 'balans' };
  if (!asks && has(/\bdonker\b/)) return { intent: 'switch', on: false, kinds: ['lights'], rooms: named(main), except: named(exception), delay: delayIn(main) };
  return { intent: 'unsure', reason: 'unknown' };
}
