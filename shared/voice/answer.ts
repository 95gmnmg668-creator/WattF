import { BANDS, bandOf } from '../bands.ts';
import { capital, list } from '../format.ts';
import { HOUR } from '../time.ts';
import type { Kind, State, WeatherHour } from '../types.ts';
import { outlook, restOfToday, tomorrow, type Outlook } from './outlook.ts';
import { DAY_KINDS, kindOf, LEVELS, programs, stepsFor, type Favourites, type Step, type Warmth } from './programs.ts';
import { sayAbout, sayDegrees, sayEuro, sayTime } from './speak.ts';
import { understand, type Meaning } from './understand.ts';

export interface Reply {
  /** Spoken text: short, no symbols, the most important thing first. */
  say: string;
  /** What WattF would do. Nothing is ever carried out: WattF cannot control devices. */
  steps: Step[];
  /** true when the reply ends with a question about `steps`. */
  asks: boolean;
  /** Answer to "waarom?" */
  why: string | null;
  intent: Meaning['intent'];
  /** Favourites that someone just asked to remember. Only the trial keeps them. */
  remember?: Favourites;
}

const NOT_YET = 'Ik kan nog geen apparaten bedienen.';
const EXAMPLES = 'Vraag bijvoorbeeld wat het nu kost, of je de was nu kunt doen, of wat handig is voor vandaag.';
const UNSURE: Record<Extract<Meaning, { intent: 'unsure' }>['reason'], string> = {
  negation: 'Ik doe niets, want ik hoorde niet. Zeg het nog eens zonder niet.',
  unknown: `Dat begrijp ik niet. ${EXAMPLES}`,
  unfamiliar: `Die zin ken ik niet. ${EXAMPLES}`,
  other: `Daar kan ik niet mee helpen. ${EXAMPLES}`,
  dimming: 'Dimmen en kleuren kan ik niet. Lampen kan ik alleen aan of uit zetten.',
  far: 'Ik kijk alleen naar vandaag en morgen.',
  later: 'Een vast tijdstip kan ik nog niet onthouden. Zonder tijdstip doe ik het meteen.',
  elsewhere: 'Ik ken alleen het weer bij jullie thuis.'
};
const NAMES: Partial<Record<Kind, string>> = { washer: 'de was', dishwasher: 'de vaatwasser', dryer: 'de droger', boiler: 'de boiler' };

/** Things that stay off limits however someone asks. */
const REFUSED: Partial<Record<Kind, { on: boolean; say: string }>> = {
  airfryer: { on: true, say: 'De airfryer zet ik nooit op afstand aan. Dat is brandgevaarlijk.' },
  boiler: { on: false, say: 'De boiler zet ik niet uit. Heet genoeg water houdt legionella weg. Later opwarmen kan wel.' },
  computer: { on: false, say: 'De computer zet ik niet uit. Dan kun je werk kwijtraken.' },
  solar: { on: false, say: 'De zonnepanelen laat ik met rust. Dat moet eerst goed uitgezocht zijn.' }
};

const reply = (intent: Reply['intent'], say: string, rest: Partial<Omit<Reply, 'say' | 'intent'>> = {}): Reply => ({ say, steps: [], asks: false, why: null, ...rest, intent });

/** `control` lets the trial sound as if WattF can already control devices. The app itself leaves it off. */
export interface Context {
  previous?: Reply | null;
  control?: boolean;
  /** A meaning that a language model chose, for a sentence the fixed rules do not know. */
  guess?: Meaning | null;
  favourites?: Favourites;
  warmth?: Warmth;
}

export function answer(text: string, state: State, weather: WeatherHour[], { previous = null, control = false, guess = null, favourites = {}, warmth }: Context = {}): Reply {
  const rooms = state.devices.flatMap((d) => d.report.rooms ?? []).map((x) => x.name), heard = understand(text, rooms), unknown = heard.intent === 'unsure' && heard.reason === 'unknown';
  let r = respond(unknown && guess ? guess : heard, state, weather, previous, control, favourites, warmth);
  // an order that was guessed is asked back before anything happens
  if (unknown && guess?.intent === 'switch' && r.steps.length && control) r = { ...r, say: `Bedoel je dat ik ${naming(r.steps)} ${guess.on ? 'aan' : 'uit'}zet?`, asks: true };
  // never offer what WattF cannot do
  return r.asks && !control ? { ...r, asks: false } : r.asks && !r.say.endsWith('?') ? { ...r, say: `${r.say} Zal ik dat zo doen?` } : r;
}

function respond(m: Meaning, state: State, weather: WeatherHour[], previous: Reply | null, control: boolean, favourites: Favourites, warmth?: Warmth): Reply {
  switch (m.intent) {
    case 'switch': return switching(m, state, control);
    case 'level': return leveling(m.level, state, warmth);
    case 'prefer': return preferring(m, control);
    case 'when': return timing(m.kinds, m.now, state);
    case 'cost': return costing(m.span, state);
    case 'forecast': return forecasting(m, state, weather);
    case 'today': return today(state, weather, warmth);
    case 'setup': return setup(state, weather, favourites, warmth);
    case 'status': return status(state);
    case 'why': return reply('why', previous?.why ?? 'Waarover wil je dat weten?');
    case 'yes': return reply('yes', previous?.asks ? agreed(previous.steps) : 'Waar zeg je ja op?');
    case 'no': return reply('no', 'Goed, ik laat alles zoals het is.');
    case 'help': return reply('help', EXAMPLES);
    case 'unsure': return reply('unsure', UNSURE[m.reason]);
  }
}

/** Says apart what WattF takes care of and what someone still has to do. */
function agreed(steps: Step[]): string {
  const mine = steps.filter((s) => s.by === 'wattf'), yours = steps.filter((s) => s.by === 'person');
  let done = mine.length ? `Goed, ik regel ${naming(mine)}.` : 'Goed.';
  // the machine only listens after someone pressed this button on it
  if (mine.some((s) => s.kind === 'dishwasher')) done += ' Druk op de vaatwasser nog op Start op afstand.';
  return yours.length ? `${done} ${capital(list(yours.map(lower)))} zet je zelf aan. Ik herinner je eraan.` : done;
}

function switching(m: Extract<Meaning, { intent: 'switch' }>, state: State, control: boolean): Reply {
  for (const kind of m.kinds) {
    const no = REFUSED[kind];
    if (no && no.on === m.on) return reply('switch', no.say);
  }
  if (m.strange?.length && m.kinds.includes('lights')) {
    const rooms = state.devices.flatMap((d) => d.report.rooms ?? []).map((r) => r.name);
    return reply('switch', rooms.length ? `Welke kamer bedoel je? Ik ken ${list(rooms)}.` : 'Die lamp ken ik niet.');
  }
  // starting an appliance is a question of when
  const runs = m.kinds.filter((k) => NAMES[k]);
  if (m.on && runs.length === 1 && runs[0] === 'dishwasher' && control) {
    // the dishwasher can always be started: a cheaper moment is only mentioned
    const washer = state.devices.find((d) => d.kind === 'dishwasher' && d.availability === 'live');
    if (washer && washer.report.activity !== 'running') {
      const later = state.plan.advice.find((x) => x.id === 'dishwasher'), tip = later?.bestAt != null && later.gain >= 0.1 ? ` ${capital(sayTime(later.bestAt, state.now))} is ${sayEuro(later.gain)} goedkoper.` : '';
      return reply('switch', `Goed, ik zet de vaatwasser aan.${tip}`, { steps: [{ device: washer.id, name: washer.name, kind: 'dishwasher', what: 'nu starten', by: 'wattf', at: null, gain: null }], why: 'Omdat je het vraagt.' });
    }
  }
  if (m.on && runs.length) return timing(runs, true, state, 'switch');

  const steps: Step[] = [], price = state.plan.ring[0]?.price ?? null, to = m.on ? 'aan' : 'uit';
  const missing: string[] = [];
  let kw = 0, already = 0;
  for (const kind of m.kinds) {
    const found = state.devices.filter((d) => d.kind === kind);
    if (!found.length || found.every((d) => d.availability !== 'live')) { missing.push(found[0]?.name.toLowerCase() ?? 'dat apparaat'); continue; }
    for (const d of found.filter((x) => x.availability === 'live')) {
      if (kind === 'lights') {
        const chosen = (d.report.rooms ?? []).filter((r) => (!m.rooms.length || m.rooms.includes(r.name)) && !m.except.includes(r.name));
        for (const r of chosen) {
          if (r.on === m.on) { already++; continue; }
          kw += r.watts / 1000;
          steps.push({ device: d.id, name: `Licht in ${r.name}`, kind, what: to, by: 'wattf', at: null, gain: !m.on && price != null ? (r.watts / 1000) * price : null });
        }
      } else if (['on', 'running'].includes(d.report.activity ?? '') === m.on) already++;
      else steps.push({ device: d.id, name: d.name, kind, what: to, by: 'wattf', at: null, gain: null });
    }
  }
  if (!steps.length) return reply('switch', missing.length ? `Ik kan ${list(missing)} niet bereiken.` : already ? `Alles ${m.on ? 'staat al aan' : 'is al uit'}.` : 'Die ken ik niet.');
  const what = naming(steps);
  const when = m.delay == null ? '' : m.delay % 60 ? ` over ${m.delay} minuten` : ` over ${m.delay / 60} uur`;
  const lost = missing.length ? ` ${capital(list(missing))} kan ik niet bereiken.` : '';
  return reply('switch', control ? `${m.delay == null ? 'Goed' : `Goed,${when}`}. Ik zet ${what} ${to}.${lost}` : `Ik zou${when} ${what} ${to}zetten.${lost} ${NOT_YET}`, {
    steps, why: !m.on && kw && price != null ? `Omdat je het vraagt. Het scheelt ongeveer ${sayEuro(kw * price)} per uur.` : 'Omdat je het vraagt.'
  });
}

function leveling(level: keyof typeof LEVELS, state: State, warmth?: Warmth): Reply {
  const l = LEVELS[level], steps = stepsFor(level, state, warmth), top = steps.find((s) => s.kind !== 'heatpump' && (s.gain ?? 0) >= 0.05), cooler = steps.some((s) => s.kind === 'heatpump');
  if (!top && !cooler) return reply('level', `${l.name}. Nu hoef je niets te doen.`, { steps, why: l.means });
  // less warmth is the one thing people notice, so it is always said out loud
  const parts = [top && `${capital(lower(top))} ${top.what} scheelt ${sayAbout(top.gain!)}.`, cooler && coolerBy(level)];
  return reply('level', `${l.name}. ${parts.filter(Boolean).join(' ')}`, { steps, asks: true, why: `${l.means} ${reason(state)}` });
}

function preferring({ days, level }: Extract<Meaning, { intent: 'prefer' }>, control: boolean): Reply {
  const when = days.length === 3 ? 'elke dag' : `op ${list(days.map((d) => DAY_KINDS[d].plural))}`, name = LEVELS[level].name.toLowerCase();
  if (!control) return reply('prefer', `Dat kan ik nog niet onthouden. Je bedoelt ${when} ${name}.`);
  // the heating never shifts without a yes, so a favourite is no standing permission
  const ask = LEVELS[level].cooler ? ' Of het koeler mag, vraag ik elke keer.' : '';
  return reply('prefer', `Goed, ${when} ${name}.${ask}`, { why: LEVELS[level].means, remember: Object.fromEntries(days.map((d) => [d, level])) });
}

const coolerBy = (level: keyof typeof LEVELS) => `Op dure uren wordt het tot ${LEVELS[level].cooler === 1 ? 'een graad' : 'een halve graad'} koeler.`;

function timing(kinds: Kind[], now: boolean, state: State, intent: Reply['intent'] = 'when'): Reply {
  const known = kinds.filter((k) => NAMES[k]);
  if (!known.length) return reply(intent, 'Daarvoor maakt het tijdstip weinig uit.');
  if (!state.plan.ring.length) return reply(intent, 'Ik heb nu geen prijzen, dus dat kan ik niet zeggen.');
  const kind = known[0]!, device = state.devices.find((d) => d.kind === kind), a = state.plan.advice.find((x) => x.id === device?.id || (kind === 'dishwasher' && x.id === 'dishwasher'));
  if (!a) return reply(intent, device?.report.activity === 'running' ? `${capital(NAMES[kind]!)} draait al.` : `Over ${NAMES[kind]} weet ik nu niets.`);
  const what = capital(NAMES[kind]!), at = a.bestAt == null ? null : sayTime(a.bestAt, state.now), why = reason(state);
  if (state.plan.mood === 'use') return reply(intent, `Ja, nu is een goed moment. Je hebt zon over, en ${NAMES[kind]} kost bijna niets.`.replace('kost bijna niets', a.costNow < 0.05 ? 'kost bijna niets' : `kost ${sayEuro(a.costNow)}`), { why });
  if (at == null || a.gain < 0.01) return reply(intent, `${now ? 'Ja, doe maar' : 'Nu'}. Later wordt het niet goedkoper.`, { why });
  const step = stepsFor('streng', state).find((s) => s.device === device!.id), steps = step ? [step] : [], timer = step?.timer ? ' Dat kan met het startuitstel op de machine, als die dat heeft.' : '';
  if (!a.wait) return reply(intent, `${now ? 'Ja, dat kan' : 'Dat maakt weinig uit'}. Wachten tot ${at.replace(' om ', ' ')} scheelt maar ${sayEuro(a.gain)}.`, { steps, why });
  return reply(intent, `Liever ${at}. ${what} kost nu ${sayEuro(a.costNow)}, en dan ${a.costBest < 0.01 ? 'niets' : sayEuro(a.costBest)}.${timer}`, { steps, why });
}

function costing(span: 'now' | 'day', { money, plan, now }: State): Reply {
  if (span === 'day') {
    if (money.today == null || money.soFar == null) return reply('cost', 'Dat weet ik nu niet, want ik mis prijzen.');
    const total = money.today < 0 ? `Vandaag verdien je ongeveer ${sayEuro(money.today)}` : `Vandaag kost ongeveer ${sayEuro(money.today)}`;
    return reply('cost', `${total}. Tot nu toe is het ${money.soFar < 0 ? 'min ' : ''}${sayEuro(money.soFar)}.`, { why: 'De rest van de dag is een schatting, met de prijzen van vandaag.' });
  }
  if (money.perHour == null) return reply('cost', 'Dat weet ik nu niet. De meter is niet bereikbaar.');
  const amount = sayEuro(money.perHour), peak = plan.peak?.active ? ` Dat blijft duur tot ${sayTime(plan.peak.end, now)}.` : '';
  if (money.exporting && money.perHour >= 0.005) return reply('cost', `Het kost nu ${amount} per uur, want terugleveren kost op dit moment geld. Zet dus gerust iets aan.`, { why: 'Je panelen leveren meer dan je gebruikt, en de prijs voor teruglevering is negatief.' });
  return reply('cost', Math.abs(money.perHour) < 0.005 ? 'Het kost nu niets.' : money.perHour < 0 ? `Je verdient nu ${amount} per uur.` : `Het kost nu ${amount} per uur.${peak}`, { why: reasonPrice(plan.ring[0]?.price) });
}

function forecasting(m: Extract<Meaning, { intent: 'forecast' }>, state: State, weather: WeatherHour[]): Reply {
  const { now } = state, next = m.day === 'tomorrow', view = outlook(...(next ? tomorrow(now) : restOfToday(now)), state.prices, weather), day = next ? 'Morgen' : 'Vandaag';
  if (!view) return reply('forecast', 'Ik heb nu geen voorspelling.');
  const parts: string[] = [];
  if (m.about !== 'price') parts.push(sky(day, view));
  if (m.about !== 'weather') {
    const guess = view.known ? '' : ' Dat is mijn schatting.';
    parts.push((view.peak ? `Stroom is het duurst ${sayTime(view.peak.top, now)}, tot ${sayEuro(view.peak.price)} per kilowattuur.` : 'Er komt geen dure piek.')
      + (view.spread >= 0.1 ? ` Het goedkoopst is ${sayTime(view.cheapest.start, now)}.` : ' De prijs blijft ongeveer gelijk.') + guess);
  }
  return reply('forecast', parts.join(' '), { why: 'Prijzen komen van de stroombeurs. Koud, mistig en windstil weer maakt stroom meestal duurder. Zon en wind maken het goedkoper.' });
}

function sky(day: string, v: Outlook): string {
  if (v.coldest == null || v.warmest == null) return 'Het weer weet ik nu niet.';
  const kind = v.fog ? 'mistig' : v.sunny ? 'zonnig' : (v.wind ?? 0) >= 30 ? 'winderig' : 'grijs', low = Math.round(v.coldest), high = Math.round(v.warmest);
  return `${day} is het ${kind}, ${low === high ? sayDegrees(high) : `${sayDegrees(low).replace(' graden', '')} tot ${sayDegrees(high)}`}.`;
}

/** "Wat moet ik doen" is about someone's own hands, so what WattF would arrange by itself is left out. */
function today(state: State, weather: WeatherHour[], warmth?: Warmth): Reply {
  const list = programs(state, weather, 'zuinig', warmth), best = list.find((p) => p.id === 'piek') ?? list[0];
  if (!best) return reply('today', 'Ik heb nu geen prijzen, dus ik weet het niet.');
  if (state.plan.mood === 'use') return reply('today', 'Je hebt nu zon over. Zet nu aan wat je vandaag nodig hebt.', { why: reason(state) });
  if (best.id === 'rust') return reply('today', `Vandaag hoef je niets te doen. ${best.why}`, { why: reason(state) });
  const yours = stepsFor('zuinig', state).filter((s) => ['washer', 'dryer', 'dishwasher'].includes(s.kind) && s.at != null);
  // things that can wait for the same moment are one thing to remember; the screen shows the rest
  const moments = [...new Set(yours.map((s) => s.at!))], gainAt = (at: number) => yours.filter((s) => s.at === at).reduce((n, s) => n + s.gain!, 0), first = moments.sort((a, b) => gainAt(b) - gainAt(a))[0];
  if (first == null) return reply('today', `${best.why} Zet dan zo min mogelijk aan. Verder hoef je niets te doen.`, { steps: best.steps.filter((s) => s.kind !== 'heatpump'), why: reason(state) });
  const same = yours.filter((s) => s.at === first);
  return reply('today', `${best.why} Wacht met ${listNames(same)} tot ${sayTime(first, state.now).replace(' om ', ' ')}. Dat scheelt ${sayAbout(gainAt(first))}.`, { steps: yours, why: reason(state) });
}

function setup(state: State, weather: WeatherHour[], favourites: Favourites, warmth?: Warmth): Reply {
  const { now } = state, view = outlook(now, now + 24 * HOUR, state.prices, weather), kind = view && kindOf(view), favourite = kind ? favourites[kind] : undefined;
  const best = programs(state, weather, favourite, warmth)[0];
  if (!best || !kind) return reply('setup', 'Ik heb nu geen prijzen, dus ik weet het niet.');
  const gain = best.gain >= 0.05 ? ` Alles samen scheelt dat tot ${sayAbout(best.gain)}.` : '';
  if (favourite) {
    const steps = stepsFor(favourite, state, warmth), cooler = steps.some((x) => x.kind === 'heatpump') ? ` ${coolerBy(favourite)}` : '';
    return reply('setup', `Het is ${DAY_KINDS[kind].name}, dus ${LEVELS[favourite].name.toLowerCase()}, zoals je wilde.${best.id === 'rust' ? '' : gain}${cooler}`, { steps, asks: steps.length > 0, why: `${LEVELS[favourite].means} ${reason(state)}` });
  }
  if (best.id === 'rust') return reply('setup', `Niets. ${best.why}`, { why: reason(state) });
  return reply('setup', `Het programma ${best.name.toLowerCase()}. ${best.why}${gain}`, { steps: best.steps, asks: best.steps.length > 0, why: reason(state) });
}

function status(state: State): Reply {
  const rooms = state.devices.filter((d) => d.kind === 'lights' && d.availability === 'live').flatMap((d) => d.report.rooms ?? []).filter((r) => r.on).map((r) => r.name);
  const on = state.devices.filter((d) => d.availability === 'live' && ['tv', 'console', 'dishwasher', 'airco', 'washer', 'dryer'].includes(d.kind) && ['on', 'running'].includes(d.report.activity ?? '')).map((d) => d.name);
  const parts = [rooms.length ? `Het licht is aan in ${list(rooms)}.` : 'Alle lampen zijn uit.', on.length ? `Ook aan: ${list(on)}.` : ''];
  return reply('status', parts.filter(Boolean).join(' '), { why: 'Dat melden de apparaten zelf.' });
}

const listNames = (steps: Step[]) => list(steps.map(lower));
/** The same, with all lit rooms said in one go. */
const naming = (steps: Step[]) => {
  const rooms = steps.filter((s) => s.kind === 'lights').map((s) => s.name.replace('Licht in ', ''));
  return list([...(rooms.length ? [`het licht in ${list(rooms)}`] : []), ...steps.filter((s) => s.kind !== 'lights').map(lower)]);
};
const lower = (s: Step) => NAMES[s.kind] ?? `${s.kind === 'lights' ? 'het' : 'de'} ${s.name.replace('Licht', 'licht').replace(/^[A-Z]/, (c) => c.toLowerCase())}`;
const reasonPrice = (price: number | undefined) => (price == null ? 'Ik heb nu geen prijs.' : `Stroom kost nu ${sayEuro(price)} per kilowattuur. Dat is ${{ laag: 'laag', klein: 'iets duurder', duur: 'duur', 'zeer-duur': 'heel duur' }[bandOf(price).name]}.`);

function reason({ plan, now }: State): string {
  const price = plan.ring[0]?.price, first = reasonPrice(price);
  if (plan.mood === 'use') return 'Je panelen leveren meer dan je gebruikt, en terugleveren brengt weinig op.';
  if (plan.peak && !plan.peak.active) return `${first} De piek begint ${sayTime(plan.peak.start, now)}, tot ${sayEuro(plan.peak.top)}.`;
  if (plan.peak) return `${first} Na ${sayTime(plan.peak.end, now).replace(/^.* om /, '')} zakt de prijs onder ${sayEuro(BANDS[0].to)}.`;
  return first;
}
