import { bandOf } from '../bands.ts';
import { COOLED } from '../boiler.ts';
import { dayStart } from '../bins.ts';
import { capital, dateLong, list } from '../format.ts';
import { dayOut, everybody, jacketFor, jacketLines } from '../jacket.ts';
import { WORTH_A_TIP } from '../plan.ts';
import { taskIn, type TaskWish } from '../tasks.ts';
import type { Advice, HeatingTip, Kind, Room, State, WeatherHour } from '../types.ts';
import { outlook, restOfToday, tomorrow, type Outlook } from './outlook.ts';
import { sayAbout, sayDegrees, sayEuro, sayPeriod, sayTime } from './speak.ts';
import { understand, type Meaning } from './understand.ts';

/** Something to switch. Only the imagined household ever listens to it. */
export interface Order { kind: Kind; device: string; /** Room id, for lights. */ room: string | null; on: boolean; /** Minutes to wait. */ delay: number }

export interface Reply {
  /** Can be read aloud: short, no symbols, the most important thing first. */
  say: string;
  intent: Meaning['intent'] | 'task';
  /** Answer to "waarom?" */
  why: string | null;
  /** Id of the question about the heating that `say` ends with. */
  heating: string | null;
  orders: Order[];
  /** Answer to the question about the heating that was asked before. */
  consent: boolean | null;
  /** What to remember for the family. */
  task: TaskWish | null;
}
/** What the screen remembers of the reply before. */
export type Previous = Partial<Pick<Reply, 'why' | 'heating'>>;

const NOT_YET = 'Ik kan nog geen apparaten bedienen.';
const EXAMPLES = 'Vraag bijvoorbeeld wat het nu kost, of de was nu kan, of hoe het morgen wordt.';
const UNSURE: Record<Extract<Meaning, { intent: 'unsure' }>['reason'], string> = {
  negation: 'Ik doe niets, want ik hoorde niet. Zeg het nog eens zonder niet.',
  unknown: `Dat begrijp ik niet. ${EXAMPLES}`,
  unfamiliar: `Die zin ken ik niet. ${EXAMPLES}`,
  other: `Daar kan ik niet mee helpen. ${EXAMPLES}`,
  dimming: 'Dimmen en kleuren kan ik niet. Lampen kan ik alleen aan of uit zetten.',
  far: 'Ik kijk alleen naar vandaag en morgen.',
  later: 'Een vast tijdstip kan ik nog niet onthouden.',
  elsewhere: 'Ik ken alleen het weer bij jullie thuis.'
};
const NAMES: Partial<Record<Kind, string>> = { washer: 'de was', dishwasher: 'de vaatwasser', dryer: 'de droger', boiler: 'de boiler' };

const HEATING = 'De verwarming zet ik niet aan of uit. Ik vraag alleen of het een halve graad warmer of koeler mag.';
const RUNNING = 'Een programma dat loopt breek ik niet af.';
/** Things that stay off limits however someone asks. */
const REFUSED: Partial<Record<Kind, { on?: string; off?: string }>> = {
  airfryer: { on: 'De airfryer zet ik nooit op afstand aan. Dat is brandgevaarlijk.' },
  boiler: { off: 'De boiler zet ik niet uit. Heet genoeg water houdt legionella weg. Later opwarmen kan wel.' },
  heatpump: { on: HEATING, off: HEATING },
  computer: { off: 'De computer zet ik niet uit. Dan kun je werk kwijtraken.' },
  solar: { on: 'De zonnepanelen laat ik met rust.', off: 'De zonnepanelen laat ik met rust.' },
  washer: { off: RUNNING }, dryer: { off: RUNNING }, dishwasher: { off: RUNNING }
};

const reply = (intent: Reply['intent'], say: string, rest: Partial<Omit<Reply, 'say' | 'intent'>> = {}): Reply => ({ say, why: null, heating: null, orders: [], consent: null, task: null, ...rest, intent });

/** The name someone gave a room, for example that of the person who lives in it. */
const nameOf = (room: Room, state: State) => state.settings.roomNames[room.id]?.trim() || room.name;
const roomsOf = (state: State) => state.devices.flatMap((d) => d.report.rooms ?? []);

/** `control`: whether orders are carried out, which is only so in the imagined household. */
export function answer(text: string, state: State, weather: WeatherHour[], control: boolean, previous: Previous = {}): Reply {
  const wish = remembering(text, state, false);
  if (wish) return wish;
  const m = understand(text, [...new Set(roomsOf(state).flatMap((r) => [nameOf(r, state), r.name]))]);
  switch (m.intent) {
    case 'switch': return switching(m, state, control);
    case 'level': return leveling(m.level, state);
    case 'prefer': return reply('prefer', 'Dat kan ik nog niet onthouden. Vraag het op de dag zelf.');
    case 'when': return timing(m.kinds, m.now, state);
    case 'cost': return costing(m.span, state);
    case 'forecast': return forecasting(m, state, weather);
    case 'jacket': return dressing(m.day === 'tomorrow', state, weather);
    case 'today': case 'setup': return today(m.intent, state);
    case 'status': return status(state);
    case 'why': return reply('why', previous.why ?? 'Waarover wil je dat weten?', { heating: previous.heating ?? null });
    case 'yes': return previous.heating ? reply('yes', 'Goed, zo doe ik het. Toch niet? Zeg dan nee.', { heating: previous.heating, consent: true }) : reply('yes', 'Waar zeg je ja op?');
    case 'no': return previous.heating ? reply('no', 'Goed, de verwarming blijft zoals hij is.', { heating: previous.heating, consent: false }) : reply('no', 'Goed, ik laat alles zoals het is.');
    case 'help': return reply('help', EXAMPLES);
    case 'unsure': return (['unknown', 'other'].includes(m.reason) && remembering(text, state, true)) || reply('unsure', UNSURE[m.reason]);
  }
}

/** Something not to forget, or a question about that. null when the sentence is about something else. */
function remembering(text: string, { now, tasks }: State, loose: boolean): Reply | null {
  if (/^(wat|welke)\b.*\b(niet vergeten|onthouden|taken)\b/i.test(text.trim())) {
    const open = tasks.due.filter((t) => !t.done).map((t) => t.text), later = tasks.later.filter((t) => !t.done).slice(0, 3).map((t) => `${capital(dateLong(dayStart(t.from!)))}: ${t.text}.`);
    return reply('task', [open.length ? `Niet vergeten: ${list(open)}.` : later.length ? 'Vandaag niets.' : 'Er staat niets om te onthouden.', ...later].join(' '));
  }
  const wish = taskIn(text, now, loose);
  if (!wish) return null;
  if (wish === 'what') return reply('task', 'Wat mag je niet vergeten? Zeg bijvoorbeeld: melk niet vergeten.');
  if (wish === 'day') return reply('task', 'Die dag ken ik niet. Noem een dag zoals zaterdag of 3 januari. Herhalen kan ik nog niet.');
  return reply('task', `Staat erbij${wish.from ? ` voor ${dateLong(dayStart(wish.from))}` : ''}.${wish.clock ? ' Op dat tijdstip geef ik geen seintje.' : ''}`, { task: wish });
}

function switching(m: Extract<Meaning, { intent: 'switch' }>, state: State, control: boolean): Reply {
  for (const kind of m.kinds) {
    const no = REFUSED[kind]?.[m.on ? 'on' : 'off'];
    if (no) return reply('switch', no);
  }
  if (m.strange?.length && m.kinds.includes('lights')) {
    const rooms = roomsOf(state).map((r) => nameOf(r, state));
    return reply('switch', rooms.length ? `Welke kamer bedoel je? Ik ken ${list(rooms)}.` : 'Die lamp ken ik niet.');
  }
  const after = m.delay == null ? '' : m.delay % 60 ? ` over ${m.delay} minuten` : ` over ${m.delay / 60} uur`, delay = m.delay ?? 0;
  if (m.on && m.kinds.includes('dishwasher')) return dishwasher(state, control, after, delay);
  // starting another appliance is a question of when
  const runs = m.kinds.filter((k) => NAMES[k]);
  if (runs.length) return timing(runs, true, state, 'switch');

  const orders: Order[] = [], names: string[] = [], rooms: string[] = [], missing: string[] = [], price = state.plan.ring[0]?.price ?? null;
  let kw = 0, already = 0;
  for (const kind of m.kinds) {
    const found = state.devices.filter((d) => d.kind === kind), live = found.filter((d) => d.availability === 'live');
    if (!live.length) { missing.push(found[0]?.name.toLowerCase() ?? 'dat apparaat'); continue; }
    for (const d of live) {
      if (kind === 'lights') {
        const named = (r: Room, all: string[]) => all.includes(r.name) || all.includes(nameOf(r, state));
        for (const r of (d.report.rooms ?? []).filter((x) => (!m.rooms.length || named(x, m.rooms)) && !named(x, m.except))) {
          if (r.on === m.on) { already++; continue; }
          kw += r.watts / 1000;
          rooms.push(nameOf(r, state));
          orders.push({ kind, device: d.id, room: r.id, on: m.on, delay });
        }
      } else if (['on', 'running'].includes(d.report.activity ?? '') === m.on) already++;
      else { names.push(d.name.toLowerCase()); orders.push({ kind, device: d.id, room: null, on: m.on, delay }); }
    }
  }
  if (!orders.length) return reply('switch', missing.length ? `Ik kan ${list(missing)} niet bereiken.` : already ? `Dat ${m.on ? 'staat al aan' : 'is al uit'}.` : 'Die ken ik niet.');
  const what = list([...(rooms.length ? [`het licht in ${list(rooms)}`] : []), ...names]), to = m.on ? 'aan' : 'uit';
  const lost = missing.length ? ` ${capital(list(missing))} kan ik niet bereiken.` : '';
  return reply('switch', control ? `Goed, ik zet${after} ${what} ${to}.${lost}` : `Ik zou${after} ${what} ${to}zetten. ${NOT_YET}`, {
    orders: control ? orders : [], why: !m.on && kw && price != null ? `Omdat je het vraagt. Het scheelt ongeveer ${sayEuro(kw * price)} per uur.` : 'Omdat je het vraagt.'
  });
}

/** The dishwasher can always be started: a cheaper moment is only mentioned. */
function dishwasher(state: State, control: boolean, after: string, delay: number): Reply {
  const machine = state.devices.find((d) => d.kind === 'dishwasher'), a = state.plan.advice.find((x) => x.id === 'dishwasher');
  if (machine?.availability !== 'live') return reply('switch', 'Ik kan de vaatwasser niet bereiken. Je kunt hem altijd zelf aanzetten.');
  if (machine.report.activity === 'running') return reply('switch', 'De vaatwasser draait al.');
  const cheaper = a?.bestAt != null && a.gain >= WORTH_A_TIP ? ` ${capital(sayTime(a.bestAt, state.now))} is ${sayEuro(a.gain)} goedkoper.` : '';
  if (!control) return reply('switch', `Zet hem gerust aan.${cheaper} ${NOT_YET}`);
  return reply('switch', `Goed, ik zet${after} de vaatwasser aan.${cheaper}`, { why: 'Omdat je het vraagt. De vaatwasser mag altijd aan.', orders: [{ kind: 'dishwasher', device: machine.id, room: null, on: true, delay }] });
}

const kindOf = (a: Advice, state: State) => state.devices.find((d) => d.id === a.id || d.kind === a.id)?.kind;

/** The moment that saves most, with everything that can wait for it. */
function bestWait(state: State): string | null {
  const groups = new Map<number, Advice[]>(), total = (l: Advice[]) => l.reduce((n, a) => n + a.gain, 0);
  for (const a of state.plan.advice) if (a.bestAt != null && a.gain >= WORTH_A_TIP - 1e-9 && NAMES[kindOf(a, state)!]) groups.set(a.bestAt, [...(groups.get(a.bestAt) ?? []), a]);
  const best = [...groups].sort((a, b) => total(b[1]) - total(a[1]))[0];
  return best ? `Wacht met ${list(best[1].map((a) => NAMES[kindOf(a, state)!]!))} tot ${until(best[0], state.now)}. Dat scheelt ongeveer ${sayAbout(total(best[1]))}.` : null;
}

function warmthQuestion({ warm, rest }: HeatingTip, now: number): string {
  const first = warm ?? rest!, then = warm && rest ? ', en later een halve graad koeler' : '';
  return `Mag het ${sayPeriod(first.start, first.end, now)} een halve graad ${warm ? 'warmer' : 'koeler'}${then}?`;
}

/** Thrift is advice. The one thing that needs a yes is the heating, and it is asked again every time. */
function leveling(level: 'comfort' | 'zuinig' | 'streng', state: State): Reply {
  if (level === 'comfort') return reply('level', 'Goed. De verwarming verandert alleen na jouw ja.');
  const { heating } = state, wait = state.plan.mood === 'use' ? 'Zet nu aan wat je nodig hebt, want je hebt zon over.' : bestWait(state);
  if (heating?.answer) return reply('level', wait ?? 'De verwarming doet al mee. Verder hoef je niets te doen.', { why: reason(state) });
  if (heating?.asks) return reply('level', `${wait ? `${wait} ` : ''}${warmthQuestion(heating, state.now)}`, { heating: heating.id, why: `De verwarming zo verschuiven scheelt naar schatting ${sayAbout(heating.gain)}.` });
  return reply('level', wait ?? 'Je hoeft nu niets te doen.', { why: reason(state) });
}

function today(intent: 'today' | 'setup', state: State): Reply {
  const { plan, now } = state, why = reason(state);
  if (!plan.ring.length) return reply(intent, 'Ik heb nu geen prijzen, dus ik weet het niet.');
  if (plan.mood === 'use') return reply(intent, 'Je hebt nu zon over. Zet nu aan wat je vandaag nodig hebt.', { why });
  const wait = bestWait(state), peak = !plan.peak ? '' : plan.peak.active ? `Stroom is nu duur, tot ${sayTime(plan.peak.end, now)}. ` : `${capital(sayTime(plan.peak.start, now))} wordt stroom duur. `;
  return reply(intent, `${peak}${wait ?? (peak ? 'Zet dan zo min mogelijk aan.' : 'Je hoeft nu niets te doen. Wachten scheelt weinig.')}`, { why });
}

const until = (ms: number, now: number) => sayTime(ms, now).replace(' om ', ' ');

function timing(kinds: Kind[], now: boolean, state: State, intent: Reply['intent'] = 'when'): Reply {
  const kind = kinds.find((k) => NAMES[k]);
  if (!kind) return reply(intent, 'Daarvoor maakt het tijdstip weinig uit.');
  if (!state.plan.ring.length) return reply(intent, 'Ik heb nu geen prijzen, dus dat kan ik niet zeggen.');
  const device = state.devices.find((d) => d.kind === kind), a = state.plan.advice.find((x) => x.id === device?.id || x.id === kind), what = capital(NAMES[kind]!);
  if (!a) {
    const { temperature, target } = device?.report ?? {};
    if (device?.report.activity === 'running') return reply(intent, `${what} draait al.`);
    return reply(intent, kind === 'boiler' && temperature != null && target != null && target - temperature < COOLED ? 'Het water is nog warm, dus opwarmen hoeft nu niet.' : `Over ${NAMES[kind]} weet ik nu niets.`);
  }
  const why = reason(state);
  if (state.plan.mood === 'use') return reply(intent, `Ja, nu is een goed moment. Je hebt zon over, en ${NAMES[kind]} kost ${a.costNow < 0.05 ? 'bijna niets' : sayEuro(a.costNow)}.`, { why });
  if (a.bestAt == null || a.gain < 0.01) return reply(intent, `${now ? 'Ja, doe maar' : 'Nu'}. Later wordt het niet goedkoper.`, { why });
  if (!a.wait) return reply(intent, `${now ? 'Ja, dat kan' : 'Dat maakt weinig uit'}. Wachten tot ${until(a.bestAt, state.now)} scheelt maar ${sayEuro(a.gain)}.`, { why });
  const lead = kind === 'dishwasher' && now ? `Het mag, maar ${sayTime(a.bestAt, state.now)} is goedkoper.` : `Liever ${sayTime(a.bestAt, state.now)}.`;
  return reply(intent, `${lead} ${what} kost nu ${sayEuro(a.costNow)}, en dan ${a.costBest < 0.01 ? 'niets' : sayEuro(a.costBest)}.`, { why });
}

function costing(span: 'now' | 'day' | 'rate' | 'use' | 'saved', { money, plan, now, use, saved }: State): Reply {
  if (span === 'rate') {
    const price = plan.ring[0]?.price;
    return reply('cost', price == null ? 'Ik heb nu geen prijs.' : `Stroom kost nu ${price < -0.004 ? 'min ' : ''}${sayEuro(price)} per kilowattuur.`, { why: 'Prijzen komen van de stroombeurs. Belasting en opslag zitten erin.' });
  }
  if (span === 'saved') {
    if (!saved) return reply('cost', 'Dat kan ik nog niet zien.');
    const say = (n: number) => (n < 0.005 ? 'nog niets' : `ongeveer ${sayEuro(n)}`);
    return reply('cost', `Vandaag heb je ${say(saved.today)} bespaard. Deze maand is het ${say(saved.month)}.`, { why: 'Ik tel alleen tips die je hebt gevolgd, en vergelijk met meteen starten.' });
  }
  if (span === 'use') return reply('cost', use == null ? 'Dat weet ik nu niet.' : `Je gebruikt nu ongeveer ${Math.round(use / 50) * 50} watt.`, { why: use == null ? null : 'Dat komt van de meter en de zonnepanelen samen.' });
  if (span === 'day') {
    if (money.today == null || money.soFar == null) return reply('cost', 'Dat weet ik nu niet, want ik mis prijzen.');
    const total = money.today < 0 ? `Vandaag verdien je ongeveer ${sayEuro(money.today)}` : `Vandaag kost ongeveer ${sayEuro(money.today)}`;
    return reply('cost', `${total}. Tot nu toe is het ${money.soFar < -0.004 ? 'min ' : ''}${sayEuro(money.soFar)}.`, { why: 'De rest van de dag is een schatting, met de prijzen van vandaag.' });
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
    parts.push((view.peak ? `Stroom is het duurst ${sayTime(view.peak.top, now)}, tot ${sayEuro(view.peak.price)} per kilowattuur.` : 'Er komt geen dure piek.')
      + (view.spread >= 0.1 ? ` Het goedkoopst is ${sayTime(view.cheapest.start, now)}.` : ' De prijs blijft ongeveer gelijk.') + (view.known ? '' : ' Dat is mijn schatting.'));
  }
  return reply('forecast', parts.join(' '), { why: 'Prijzen komen van de stroombeurs. Koud, mistig en windstil weer maakt stroom meestal duurder. Zon en wind maken het goedkoper.' });
}

/** The same advice as on the screen, in words that can be read aloud. */
function dressing(next: boolean, state: State, weather: WeatherHour[]): Reply {
  const day = dayOut(state.now, next), time = (ms: number) => sayTime(ms, state.now).replace(/^.* om /, '');
  const people = everybody(state.settings.wearers).flatMap(({ name, shift }) => { const a = jacketFor(weather, state.rain, day, shift, time, sayDegrees); return a ? [{ name, ...a }] : []; });
  if (!people.length) return reply('jacket', 'Het weer weet ik nu niet.');
  const lines = jacketLines(people), said = lines[0]!.startsWith('Jas: ') ? people.map((p) => `${p.name}: ${p.title.toLowerCase()}`) : lines;
  return reply('jacket', `${day.tomorrow ? 'Morgen. ' : ''}${said.join('. ')}.`, { why: people[0]!.text });
}

function sky(day: string, v: Outlook): string {
  if (v.coldest == null || v.warmest == null) return 'Het weer weet ik nu niet.';
  const kind = v.fog ? 'mistig' : v.wet ? 'nat' : v.sunny ? 'zonnig' : (v.wind ?? 0) >= 30 ? 'winderig' : 'grijs', low = Math.round(v.coldest), high = Math.round(v.warmest);
  return `${day} is het ${kind}, ${low === high ? sayDegrees(high) : `${sayDegrees(low).replace(/ gra.*/, '')} tot ${sayDegrees(high)}`}.`;
}

function status(state: State): Reply {
  const rooms = roomsOf(state).filter((r) => r.on).map((r) => nameOf(r, state));
  const on = state.devices.filter((d) => d.availability === 'live' && ['tv', 'console', 'dishwasher', 'airco', 'washer', 'dryer'].includes(d.kind) && (d.report.activity === 'running' || (d.report.activity === 'on' && d.kind !== 'dishwasher'))).map((d) => d.name);
  const known = state.devices.some((d) => d.kind === 'lights' && d.availability === 'live');
  const parts = [!known ? 'Van de lampen weet ik het niet.' : rooms.length ? `Het licht is aan in ${list(rooms)}.` : 'Alle lampen zijn uit.', on.length ? `Ook aan: ${list(on)}.` : ''];
  return reply('status', parts.filter(Boolean).join(' '), { why: 'Dat melden de apparaten zelf.' });
}

const reasonPrice = (price: number | undefined) => (price == null ? 'Ik heb nu geen prijs.' : `Stroom kost nu ${sayEuro(price)} per kilowattuur. Dat is ${{ laag: 'laag', klein: 'iets duurder', duur: 'duur', 'zeer-duur': 'heel duur' }[bandOf(price).name]}.`);

function reason({ plan, now }: State): string {
  const first = reasonPrice(plan.ring[0]?.price);
  if (plan.mood === 'use') return 'Je panelen leveren meer dan je gebruikt, en terugleveren brengt weinig op.';
  if (plan.peak && !plan.peak.active) return `${first} De piek begint ${sayTime(plan.peak.start, now)}, tot ${sayEuro(plan.peak.top)}.`;
  return plan.peak ? `${first} De piek duurt tot ${sayTime(plan.peak.end, now)}.` : first;
}
