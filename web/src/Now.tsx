import { useCallback, useState } from 'react';
import { BANDS, bandOf, colorOf } from '../../shared/bands.ts';
import { backText, binText, type BinKind } from '../../shared/bins.ts';
import { moodOf } from '../../shared/dishes.ts';
import { ago, at, capital, clock, dayName, dayOf, degrees, euro, euroRound, lasting, list, moment, monthOnly, period, versionText } from '../../shared/format.ts';
import { jacketLines } from '../../shared/jacket.ts';
import { WORTH_A_TIP } from '../../shared/plan.ts';
import { HOUR, localDate } from '../../shared/time.ts';
import type { Dishes, Finish, HeatingShift, HeatingTip, Plan, Settings, State } from '../../shared/types.ts';
import type { BoostTap, Wish } from './api.ts';
import { Ask } from './Ask.tsx';
import { leftWarm, outcomeOf } from './Boost.tsx';
import { Battery } from './Battery.tsx';
import { Bin } from './Bin.tsx';
import { Dial, type Seen } from './Dial.tsx';
import type { Heavens } from '../../shared/heavens.ts';
import { Gaze, heavensNow, HeavenPanel, HeavenSign, isFlat } from './Heavens.tsx';
import { Face } from './Face.tsx';
import { momentAt } from './Sky.tsx';
import { Fireworks } from './NewYear.tsx';
import { SHOWN, usePraise } from './praise.ts';
import { Credits, CupButton, Honour, PointPanel, type PointTap } from './Points.tsx';
import { Leave } from './Leave.tsx';
import { Planned } from './Planned.tsx';
import { LampsOff, startable, startOf, StartTip } from './Tip.tsx';
import { TaskPanel, TaskRow } from './Tasks.tsx';
import { Shortcuts } from './Shortcuts.tsx';
import { JACKET, OUTSIDE } from './hour.ts';
import { JacketPanel } from './Jacket.tsx';
import { Weather, WeatherSign } from './Weather.tsx';

const JOKES = ['Is het feest, en waarom zijn wij niet uitgenodigd?', 'De lampen vragen of ze ook even mogen gaan liggen.', 'Een vuurtoren doet het met minder.', 'Oefenen jullie voor Schiphol?', 'De bank leest niet, dat heb ik gevraagd.', 'De planten vinden het gezellig, de meter ook.', 'Zelfs de maan neemt weleens een nacht vrij.'];

/** As shown, so that the saving is exactly the difference between the two amounts on the screen. */
const cents = (n: number) => Math.max(0, Math.round(n * 100) / 100);
const cost = (n: number) => (n < 0.005 ? 'Gratis' : euro(n));

/** An old list may miss a change, and an empty bar after the last day would look like a day off. */
function calendarAge({ calendar, agenda, now }: State): string | null {
  if (calendar?.at == null || calendar.age === 'fresh') return null;
  if (calendar.age === 'expired') return `Je agenda is sinds ${dayOf(calendar.at)} niet bijgewerkt.`;
  return agenda.length ? `Agenda van ${dayName(calendar.at, now)}` : null;
}

/** Without a peak there is still a most expensive hour to look out for. */
function calmText({ ring }: Plan, now: number): string {
  const known = ring.filter((s) => s.known && s.start < now + 12 * HOUR), prices = known.map((s) => s.price), top = Math.max(...prices);
  if (top - Math.min(...prices) < 0.05) return 'Geen piek op komst';
  const dearest = known.find((s) => s.price === top)!;
  return dearest.start <= now ? 'Straks goedkoper' : `Geen piek, duurst ${at(dearest.start, now)}`;
}

function peakText({ plan, now }: State): string {
  const { peak } = plan;
  if (!plan.ring.length) return 'Geen prijzen beschikbaar';
  if (!peak) return calmText(plan, now);
  const word = peak.top >= BANDS[2].to ? 'Zeer dure piek' : peak.top >= BANDS[1].to ? 'Dure piek' : 'Kleine piek';
  return peak.active ? `${word} tot ${clock(peak.end)}` : `${word} ${at(peak.start, now)}`;
}

function advice({ plan }: State): string {
  if (!plan.ring.length) return 'Ik kan je nu geen advies geven.';
  if (plan.mood === 'wait') return `Wacht met je ${list(plan.group.names)}.`;
  if (plan.mood === 'use') return 'Zet nu alles aan. Je hebt zon over.';
  // without any device to wait for, a peak is still a peak
  if (plan.peak?.active && !plan.group.names.length) return 'Wacht met grote apparaten.';
  return bandOf(plan.ring[0]!.price) === BANDS[0] ? 'Je kunt nu alles aanzetten.' : 'Wachten scheelt nu weinig.';
}

function source(state: State): string {
  if (state.demo?.day) return 'Voorbeeldwoning, verzonnen prijzen';
  const prices = state.sources.find((s) => s.id === 'prices');
  const parts = [state.demo && 'Voorbeeldwoning', state.contract.dynamic && prices && (prices.ok ? `echte prijzen, ${state.contract.name}` : prices.at ? `prijzen van ${clock(prices.at)}` : 'prijzen niet opgehaald')];
  return state.demo || !prices?.ok ? capital(parts.filter(Boolean).join(', ')) : '';
}

/** A browser may refuse storage; the note then simply comes back after a reload. */
const storage = {
  read: (what: string) => { try { return localStorage.getItem(`wattf-${what}`); } catch { return null; } },
  write: (what: string, day: string) => { try { localStorage.setItem(`wattf-${what}`, day); } catch { /* not kept */ } }
};

/** The question about the heating. `then` is about the cooler hours after the warmer ones. */
function heatingText({ warm, rest, asks }: HeatingTip, now: number): { title: string; then: string } {
  const first = warm ?? rest!, how = `een halve graad ${first === warm ? 'warmer' : 'koeler'}`, when = period(first, now);
  return { title: asks ? `Mag het ${when} ${how}?` : `Zet de verwarming ${when} ${how}.`, then: first === warm && rest ? `${capital(period(rest, now))} een halve graad koeler. ` : '' };
}

/** What someone has to know about a yes that did not go as agreed. */
function shiftText(s: HeatingShift | null, able: boolean): { title: string; text: string; over: boolean } | null {
  if (!s) return null;
  if (s.state === 'ended') return s.reason ? { title: s.outcome === 'stopped' ? 'De verwarming schuift niet verder.' : 'De verwarming is niet verschoven zoals gepland.', text: `${s.reason}.`, over: true } : null;
  const at = degrees(s.sent?.to ?? s.held), back = degrees(s.target);
  if (!able && (s.sent || s.held !== s.target)) return { title: `De verwarming kan nog op ${at} staan.`, text: `Bedienen staat uit, dus WattF zet hem niet terug naar ${back}. Doe dat op de thermostaat, of zet Daikin bedienen weer aan.`, over: false };
  if (s.stuck) return { title: `De verwarming kan nog op ${degrees(s.held)} staan.`, text: `Terugzetten naar ${back} lukt nog niet. WattF probeert het opnieuw.`, over: false };
  return s.state === 'ending' ? { title: `De verwarming gaat terug naar ${back}.`, text: 'Dat kan een paar minuten duren.', over: false } : null;
}

/** The question about heating the water tonight, or that it did not work. What was agreed is a quiet line of its own. */
function boostText({ boost, now, devices }: State): { title: string; text: string } | null {
  if (!boost) return null;
  const { question, current, sleeps } = boost, mac = sleeps ? ' Je Mac moet dan wakker zijn.' : '';
  if (question) return { title: `Mag de boiler ${at(question.at, now)} extra verwarmen?`, text: `Dat scheelt naar schatting ${euro(question.gain)}. ${question.why && `${question.why} `}Zonder ja gebeurt er niets.${mac}` };
  const boiler = devices.find((d) => d.kind === 'boiler');
  if (current?.state === 'planned' || (current?.state === 'heating' && !current.stopping && boiler?.control)) return null;
  if (current && boiler?.control && (current.state === 'heating' || (current.state === 'ending' && current.outcome === 'stopped'))) return { title: `De boiler gaat terug naar ${degrees(current.before ?? boiler.report.target ?? 50)}.`, text: current.stuck ? 'Terugzetten lukt nog niet. WattF probeert het opnieuw.' : 'Dat kan een paar minuten duren.' };
  if (current && current.state !== 'ended' && !boiler?.control) return leftWarm(current, boiler?.report.target);
  return current?.state === 'ended' && (current.outcome === 'missed' || current.outcome === 'failed') ? outcomeOf(current, now) : null;
}

export function Now({ state, seen, see, answer, boost, dishes, binsOut, binsIn, task, point, leave, lamp, climate, open, lookBack, refresh, change }: { state: State; change: (patch: Partial<Settings>) => Promise<void>; /** Opens what yesterday cost. */ lookBack: () => void; answer: (id: string, yes: boolean) => void; boost: (tap: BoostTap) => Promise<void>; dishes: (tap: Dishes) => void; binsOut: (date: string) => void; binsIn: (date: string) => void; task: (id: number, done: boolean) => void; point: (tap: PointTap) => void; leave: (id: number) => void; lamp: (device: string, lamp: string, on: boolean) => Promise<void>; climate: (device: string, wish: Wish) => Promise<void>; /** Opens one of the devices. */ open: (device: string) => void; refresh: () => void } & Seen) {
  const [asking, setAsking] = useState(false), [panel, setPanel] = useState<'weather' | 'sky' | 'jacket' | 'tasks' | 'points' | null>(null), [gazing, setGazing] = useState<Heavens | null>(null), { praised: done, thank, stay: stayThanked, end: thanked } = usePraise();
  const { outside, sky, clockChange, plan, heating, shower, now, lights, money, finish } = state, { group } = plan, today = localDate(now);
  const dated = calendarAge(state), bin = state.bins.notice, back = state.bins.back, binsOver = !!state.bins.until && !state.bins.next, heavens = heavensNow(state);
  // the panel shows them all already
  // once WattF knows that the chore is done, its message makes room for the compliment
  const praised = done && !{ bin, back, dishes: finish }[done.chore] ? done : null;
  const crowned = praised && praised.chore !== 'dishes' && state.points.crowned && now - state.points.crowned.at < SHOWN, grand = crowned && state.points.crowned!.first ? state.points.master!.name : null;
  const taskRow = state.tasks.due.length > 0 && panel !== 'tasks';
  const [flat, setFlat] = useState(false), closeSky = useCallback(() => setGazing(null), []), closePanel = useCallback(() => setPanel(null), []), noDepth = useCallback(() => setFlat(true), [setFlat]);
  const [closed, setClosed] = useState(() => storage.read('licht')), [told, setTold] = useState(() => storage.read('klok')), [known, setKnown] = useState(() => storage.read('verwarming'));
  const close = () => { storage.write('licht', today); setClosed(today); }, tell = () => { storage.write('klok', today); setTold(today); };

  const price = plan.ring[0]?.price, calm = price != null && bandOf(price) === BANDS[0], several = (lights?.names.length ?? 0) > 1;
  // the joke about the lamps is the first to go when there is something to know about outside
  const note = lights && !outside.length && calm && closed !== today ? lights : null;
  // one tip at a time: the dishwasher first, except during a peak, when there is more to win elsewhere
  const general = !plan.tips.length || plan.mood !== 'fine' || !!note ? [null] : [];
  // a start that someone agreed to takes the place of the advice about it
  const begun = startOf(state);
  const own = [...plan.tips.filter((t) => t.id !== 'dishwasher' || !begun || begun.failed), ...(shower ? ['shower' as const] : []), ...(heating && !heating.answer && !shiftText(state.shift, state.devices.some((d) => d.kind === 'heatpump' && d.control)) ? ['heating' as const] : [])];
  const usual = (!plan.tips.length && !(shower && plan.mood === 'fine')) || (plan.peak?.active && plan.mood === 'wait') ? [...general, ...own] : [...own, ...general];
  // the question about tonight has to be answered this evening, so it goes before the other tips
  const water = boostText(state), asked = state.boost?.question, over = state.boost?.current?.state === 'ended' ? state.boost.current : null;
  const pump = state.devices.find((d) => d.kind === 'heatpump'), shift = shiftText(state.shift, !!pump?.control);
  // whoever has seen it does not need it again this month
  const year = state.heatYear?.tell && known !== state.heatYear.month ? state.heatYear : null, grown = year ? ['year' as const] : [];
  const seenYear = () => { if (year) { storage.write('verwarming', year.month); setKnown(year.month); } };
  // what cannot wait goes first
  const first = sky.filter((t) => t.urgent || t.id === 'laundry' || t.id === 'leave'), tips = [...first, ...(shift ? ['shift' as const] : []), ...(water ? ['boost' as const] : []), ...(begun && !begun.waits ? ['dishes' as const] : []), ...(plan.mood === 'wait' ? [...usual, ...grown] : [...grown, ...usual]), ...sky.filter((t) => !first.includes(t))];
  // a message about the heating that needs someone comes to the front, whatever tip is open
  const [paged, setPaged] = useState<{ to: number; past?: string; /** Someone just asked for this, so that is what they want to see. */ stay?: 'dishes' }>({ to: 0 }), stays = paged.stay ? tips.indexOf(paged.stay) : -1, turned = paged.past !== shift?.title ? 0 : stays < 0 ? paged.to : stays, turn = (to: number) => setPaged({ to, past: shift?.title }), stay = () => setPaged({ to: turned, past: shift?.title, stay: 'dishes' });
  const shown = tips[turned % tips.length] ?? null;
  // the clock never competes: only when there is no tip, peak, bad weather, appointment or message
  const busy = tips.some((t) => t != null) || !!plan.peak || plan.mood === 'wait' || !!note || !!finish || !!bin || !!back || state.trips.notices.length > 0 || !!praised || state.agenda.length > 0 || state.tasks.due.length > 0 || money.perHour == null || outside.some((w) => w.severe && w.kind !== 'snow');
  const tonight = !busy && told !== today ? clockChange : null;
  const cloud = shown && typeof shown === 'object' && 'title' in shown ? shown : null, tip = typeof shown === 'string' || cloud ? null : shown as Plan['tips'][number] | null, fresh = shown === 'shower' ? shower : null, warmth = shown === 'heating' ? heating : null, words = warmth && heatingText(warmth, now), extra = shown === 'boost' ? water : shown === 'shift' ? shift : shown === 'dishes' ? begun : null, aboutWater = shown === 'boost', more = shown === 'year' ? year : null;
  const [costNow, later, laterAt, laterPrice] = tip ? [tip.now, tip.later, tip.at, tip.price] : [group.now, group.later, group.laterAt, group.laterPrice];
  // what one tap can do about the tip, or with sun to spare
  const boiler = state.devices.find((d) => d.kind === 'boiler'), washer = startable(state), idle = state.boost && (!state.boost.current || state.boost.current.state === 'ended');
  const heatAt = idle && tip?.id === 'boiler' ? state.boost!.options.find((o) => o.at === tip.at && o.starts && o.gain >= WORTH_A_TIP) : null, heatNow = idle && !shown && plan.mood === 'use' ? state.boost!.options.find((o) => o.at <= now && o.starts && o.gain > -0.005) : null;
  const heatButton = heatNow && <button type="button" onClick={() => void boost({ now: true })}>Verwarm de boiler</button>;
  const rows = cloud || extra || more || heatAt || warmth?.off ? [] : warmth ? [{ label: 'Verwarmen zoals altijd', cost: warmth.usual, price: warmth.price }, { label: 'Op deze manier', cost: warmth.cost, price: warmth.price * (warmth.cost / warmth.usual) }]
    : fresh && price != null ? [{ label: 'Nu', cost: fresh.now, price }, { label: capital(moment(fresh.at, now)), cost: fresh.later, price: plan.ring.find((s) => s.start <= fresh.at && s.end > fresh.at)?.price ?? price }]
    : later == null || laterAt == null || price == null ? []
    : [{ label: 'Nu', cost: costNow, price }, { label: capital(moment(laterAt, now)), cost: later, price: laterPrice ?? price }];
  const most = Math.max(0.01, ...rows.map((r) => r.cost));

  const look = (at: Heavens) => { setPanel(null); setFlat(isFlat(at)); setGazing(at); };
  const gaze = gazing && <Gaze heavens={gazing} date={momentAt(state, null).date} flat={flat} failed={noDepth} close={closeSky} />;
  if (gazing && flat) return gaze;
  // the sky opens over this screen, because the house in it is where you leave from
  return (<>
    <div className={grand ? 'now grand' : 'now'}>
      <Dial state={state} seen={seen} see={see} />
      <Shortcuts state={state} lamp={lamp} climate={climate} open={open} refresh={refresh} />
      {asking ? <Ask open={setAsking} refresh={refresh} /> : panel === 'weather' ? <Weather state={state} close={closePanel} jacket={() => setPanel('jacket')} /> : panel === 'jacket' ? <JacketPanel state={state} close={closePanel} change={change} /> : panel === 'tasks' ? <TaskPanel tasks={state.tasks} tick={task} close={closePanel} /> : panel === 'points' ? <PointPanel points={state.points} now={now} tap={point} close={closePanel} /> : panel === 'sky' ? <HeavenPanel state={state} close={closePanel} go={look} /> : <>
      <button type="button" className="asker" aria-label="Vraag iets" onClick={() => setAsking(true)}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /></svg></button>
      <WeatherSign state={state} open={() => setPanel('weather')} />
      <HeavenSign heavens={heavens} open={() => setPanel('sky')} />
      {state.points.names.length > 0 && <CupButton open={() => setPanel('points')} />}
      <section className="advice">
        <p className="today">{dayOf(seen ?? now)}</p>
        <DayCost state={state} open={lookBack} />
        {outside.length > 0 && <ul className="outside" aria-label="Weer">{outside.map((w) => <li key={w.text} className={w.severe ? 'severe' : undefined}><svg aria-hidden="true" viewBox="0 0 24 24"><path d={OUTSIDE[w.kind]} /></svg>{w.text}</li>)}</ul>}
        {state.jacket?.show && <button type="button" className="jacket" onClick={() => setPanel('jacket')}><svg aria-hidden="true" viewBox="0 0 24 24"><path d={JACKET} /></svg><span>{jacketLines(state.jacket.people).map((l) => <span key={l}>{l}</span>)}</span></button>}
        <p className="peak"><span style={{ background: plan.peak ? bandOf(plan.peak.top).color : plan.ring.length ? BANDS[0].color : '#747c8b' }} />{peakText(state)}
          {tips.length > 1 && <button type="button" className="next" aria-label="Volgende tip" onClick={() => turn(turned + 1)}>{(turned % tips.length) + 1}/{tips.length}<svg viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" /></svg></button>}
        </p>
        <Planned state={state} open={open} />
        <h1>{cloud ? cloud.title : extra ? extra.title : more ? 'Je verwarming gebruikt meer dan anders.' : words ? words.title : fresh ? 'Dit is een goed moment om te douchen.' : !tip ? advice(state) : tip.id === 'boiler' ? `Laat je ${tip.name} ${at(tip.at, now)} opwarmen.` : `Zet je ${tip.name} ${at(tip.at, now)} aan.`}</h1>
        {heatAt && <p className="gain">WattF kan het water dan extra verwarmen, tot {degrees(heatAt.aim)}. Dat scheelt naar schatting {euro(heatAt.gain)}. Is het water eerder op, dan begint de boiler vanzelf eerder.{state.boost!.sleeps && ' Je Mac moet dan wakker zijn.'}</p>}
        {tip && !heatAt && <p className="gain">Dat scheelt {euro(cents(tip.now) - cents(tip.later))}. {tip.id === 'boiler' ? 'Tot dan heb je naar schatting genoeg warm water.' : 'Nu mag ook.'}{tip.id === 'boiler' && boiler && !boiler.control && state.climate && ' Wil je dat WattF dit doet, zet dan bij Instellingen Daikin bedienen aan.'}</p>}
        {heatAt && <div className="answer"><button type="button" className="go" onClick={() => void boost({ at: heatAt.at })}>Ja, doe maar</button></div>}
        {tip?.id === 'dishwasher' && washer && <StartTip now={now} key={tip.at} device={washer} moment={tip.at} full={!!finish} label="Ja, doe maar" started={() => { stay(); refresh(); }} />}
        {!shown && plan.mood === 'use' && (washer ? <StartTip now={now} device={washer} moment={null} full={!!finish} label="Start de vaatwasser" started={() => { stay(); refresh(); }} beside={heatButton} /> : heatButton && <div className="answer">{heatButton}</div>)}
        {heatNow && <p className="gain">De boiler gaat dan tot {degrees(heatNow.aim)}.</p>}
        {cloud && <p className="gain">{cloud.text}</p>}
        {extra && <p className="gain">{extra.text}</p>}
        {more && <p className="gain">In {monthOnly(more.month)} {Math.round(more.share * 100)}% meer dan een jaar eerder, ook als ik het weer meereken. Dat kostte ongeveer {euroRound(more.extra!)}.</p>}
        {more && (
          <div className="answer">
            <button type="button" onClick={() => { const pump = state.devices.find((d) => d.kind === 'heatpump'); if (pump) open(pump.id); }}>Bekijk</button>
            <button type="button" onClick={seenYear}>Oké</button>
          </div>
        )}
        {aboutWater && asked && (
          <div className="answer">
            <button type="button" onClick={() => void boost({ id: asked.id, yes: true })}>Ja</button>
            <button type="button" onClick={() => void boost({ id: asked.id, yes: false })}>Nee</button>
          </div>
        )}
        {shown === 'shift' && shift?.over && <div className="answer"><button type="button" onClick={() => answer(state.shift!.id, false)}>Oké</button></div>}
        {aboutWater && over && <div className="answer"><button type="button" onClick={() => void boost({ stop: over.id })}>Oké</button></div>}
        {fresh && <p className="gain">{capital(at(fresh.at, now))} kost dat ongeveer {euro(cents(fresh.later) - cents(fresh.now))} meer.</p>}
        {warmth && words && <p className="gain">{words.then}Dat scheelt naar schatting {euro(cents(warmth.usual) - cents(warmth.cost))}. {warmth.asks ? 'Zonder ja verandert er niets.' : warmth.off && 'Wil je dat WattF dit doet, zet dan bij Instellingen Daikin bedienen aan.'}</p>}
        {warmth?.asks && (
          <div className="answer">
            <button type="button" onClick={() => answer(warmth.id, true)}>Ja, doe maar</button>
            <button type="button" onClick={() => answer(warmth.id, false)}>Nee</button>
          </div>
        )}
        {money.perHour == null && <p>De meter is niet bereikbaar, dus wat het nu kost weet ik niet.</p>}
        {rows.map((r) => (
          <div key={r.label} className="versus">
            <span>{r.label}</span><strong>{cost(r.cost)}</strong>
            <i style={{ width: `${Math.max(4, (Math.max(0, r.cost) / most) * 100)}%`, background: colorOf(r.price) }} />
          </div>
        ))}
        {tonight && <p className="aside">{tonight} <button type="button" onClick={tell}>Goed om te weten</button></p>}
        {note && !shown && (
          <div className="note">
            <strong>{list(note.names)} {several ? 'hebben' : 'heeft'} het licht nog aan.</strong>
            <p>{plan.mood === 'use' ? 'Vandaag mag het. De zon betaalt.' : `Al ${note.hours} uur. ${JOKES[note.hours % JOKES.length]}`}</p>
            {plan.mood === 'use' ? <button type="button" onClick={close}>Mooi</button> : <LampsOff devices={state.devices} rooms={note.roomIds} lamp={lamp} close={close} now={now} />}
          </div>
        )}
      </section></>}
      {(state.trips.notices.length > 0 || finish || bin || back || binsOver || praised || state.agenda.length > 0 || taskRow || dated) && <div className="agenda">
        {state.trips.notices.map((n) => <Leave key={n.id} notice={n} tap={() => leave(n.id)} />)}
        {finish && <CleanDishes finish={finish} who={state.settings.unloader} now={now} tap={(t) => { if (t.action === 'emptied') thank('dishes'); dishes(t); }} />}
        {back && !praised && <BinsIn {...backText(back, now)} kinds={back.kinds} done={() => { thank('back', back.date); binsIn(back.date); }} />}
        {bin && <BinOut {...binText(bin, now)} last={bin.date === today} kinds={bin.kinds} done={() => { thank('bin', bin.date); binsOut(bin.date); }} />}
        {praised && <Credits key={praised.chore} praise={praised} points={state.points} now={now} tap={point} stay={stayThanked} end={thanked} />}
        {state.agenda.length > 0 && <ul aria-label="Agenda">{state.agenda.map((r) => <li key={r.start + r.text}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h16v14H4zM4 11h16M8 3v5M16 3v5" /></svg>{r.text}</li>)}</ul>}
        {taskRow && <TaskRow tasks={state.tasks} tick={task} more={() => { setAsking(false); setPanel('tasks'); }} />}
        {dated && <p className="dated">{dated}</p>}
        {binsOver && <p className="dated">De kliko-dagen zijn op. Plak een nieuwe lijst bij Instellingen.</p>}
      </div>}
      {crowned && <div className="cheer"><Fireworks />{grand && <Honour name={grand} />}</div>}
      <p className="source">{source(state)}{state.version && <span>{versionText(state.version)}</span>}<Battery /></p>
    </div>
    {gaze}
  </>);
}

/** What today cost so far, and where it ends at this rate. A tap puts yesterday next to it. */
function DayCost({ state: { money, recap, demo }, open }: { state: State; open: () => void }) {
  if (money.soFar == null || money.today == null) return null;
  const parts = <>
    <span>Vandaag tot nu<strong>{!money.measured && !demo && <i>±</i>}{euro(money.soFar)}</strong></span>
    <span>Eind van de dag<strong><i>±</i>{euro(money.today)}</strong></span>
  </>;
  return recap ? <button type="button" className="day-cost" onClick={open}>{parts}<svg viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" /></svg></button> : <div className="day-cost">{parts}</div>;
}

/** `last`: it is the morning of the collection already. */
function BinOut({ kinds, title, text, last, done }: { kinds: BinKind[]; title: string; text: string; last: boolean; done: () => void }) {
  return (
    <div className={last ? 'finish bin last' : 'finish bin'} role="status">
      <div className="klikos">{kinds.map((k) => <Bin key={k} kind={k} />)}</div>
      <p>{title}<span>{text}</span></p>
      <button type="button" onClick={done}>Staat buiten</button>
    </div>
  );
}

function BinsIn({ kinds, title, text, done }: { kinds: BinKind[]; title: string; text: string; done: () => void }) {
  return (
    <div className="finish bin back" role="status">
      <div className="klikos">{kinds.map((k) => <Bin key={k} kind={k} />)}</div>
      <p>{title}<span>{text}</span></p>
      <button type="button" onClick={done}>Staat binnen</button>
    </div>
  );
}

/** Large until someone has seen it, then a quiet line until the dishes are out. */
function CleanDishes({ finish: { name, at: since, sure, seen, told }, who, now, tap }: { finish: Finish; who: string; now: number; tap: (tap: Dishes) => void }) {
  const age = Math.max(0, now - since), face = <Face mood={moodOf(since, now)} />, out = <button type="button" onClick={() => tap({ at: since, action: 'emptied' })}>Uitgeruimd</button>;
  if (seen) return (
    <div className="finish" role="status">
      {face}
      <p>{who ? `Schone vaat voor ${who}` : 'Schone vaat, nog uitruimen'}
        {!told && age >= 60_000 && <span>Al {lasting(age)}</span>}
      </p>
      {out}
    </div>
  );
  return (
    <div className="finish" role="status">
      {face}
      <p>Je {name.toLowerCase()} {sure ? 'is' : 'hoort'} klaar{!sure && ' te zijn'}.<span>{age < 24 * HOUR ? `Sinds ${ago(since, now)}` : `Al ${lasting(age)}`}{who && `. ${who} ruimt uit`}</span></p>
      <div className="taps">{out}<button type="button" className="second" onClick={() => tap({ at: since, action: 'seen' })}>Oké</button></div>
    </div>
  );
}
