import { useEffect, useState } from 'react';
import { localDate, startOfDay } from '../../shared/time.ts';
import { DAYS, hhmm, timesText, weekday, type Next } from '../../shared/trips.ts';
import type { Trips } from '../../shared/types.ts';
import { ring, sound } from './bell.ts';
import { RouteMap } from './RouteMap.tsx';
import { Check, Row } from './Settings.tsx';
import { saveTrip, suggestPlaces } from './source.ts';
import { Toggle } from './Toggle.tsx';

const STEPS = 'https://github.com/95gmnmg668-creator/WattF/blob/main/docs/vertrek.md';
type Known = Trips['list'][number];

/** Who has to be where, on which days and how late, and whether this screen makes a sound. */
export function TripRows({ trips: { key, list }, family, demo, refresh }: { trips: Trips; /** Who live here, as filled in above. */ family: string[]; demo: boolean; refresh: () => void }) {
  const [typed, setTyped] = useState(''), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), [open, setOpen] = useState<number | 'new' | null>(null), [once, setOnce] = useState<number | null>(null), [loud, setLoud] = useState(sound.on);
  const send = async (wish: Parameters<typeof saveTrip>[0]) => {
    setBusy(true);
    const problem = await saveTrip(wish);
    setBusy(false); setWrong(problem); setSure(false);
    if (!problem) { setTyped(''); setOpen(null); setOnce(null); refresh(); }
  };
  const start = (which: typeof open) => { setWrong(null); setSure(false); setOnce(null); setOpen(which); };
  const fresh = key && !list.length;
  return (
    <>
      {!demo && (
        <Row name="Op tijd vertrekken" also="werk file verkeer" good={fresh && !wrong} note={(open == null && wrong) || (fresh ? 'Sleutel goedgekeurd. Voeg nu een vertrek toe.' : key ? 'WattF rekent met de drukte op de weg. TomTom ziet je route op zo’n honderd meter nauwkeurig, geen namen.' : 'WattF zegt wanneer je weg moet om op tijd te komen. Voor de drukte op de weg is een gratis sleutel van TomTom nodig.')}>
          <div className="link">
            {!key && <input className="name" type="text" aria-label="Sleutel van TomTom" placeholder="Sleutel" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => { setTyped(e.target.value); setWrong(null); }} />}
            {!key && <button type="button" disabled={busy || !typed.trim()} onClick={() => void send({ key: typed.trim() })}>{busy ? 'Even kijken' : 'Bewaar'}</button>}
            {!key && <a href={STEPS} target="_blank" rel="noreferrer">Stappen</a>}
            {key && open !== 'new' && <button type="button" onClick={() => start('new')}>Voeg toe</button>}
            {key && open == null && <button type="button" disabled={busy} onClick={() => (sure ? void send({ key: null }) : setSure(true))}>{sure ? 'Alles wissen?' : 'Ontkoppel'}</button>}
          </div>
        </Row>
      )}
      {open === 'new' && <TripForm trip={null} family={family} wrong={wrong} busy={busy} send={send} close={() => start(null)} />}
      {list.map((t) => (open === t.id ? <TripForm key={t.id} trip={t} family={family} wrong={wrong} busy={busy} send={send} close={() => start(null)} />
        : once === t.id && t.next ? <OnceForm key={t.next.day} trip={t} next={t.next} wrong={wrong} busy={busy} send={send} close={() => start(null)} />
        : <Row key={t.id} also="op tijd vertrekken" name={t.name} note={`${t.next && t.next.at !== t.next.usual ? `${capital(dayName(t.next.day))} één keer om ${hhmm(t.next.at)}. ` : ''}Er zijn: ${timesText(t.times)}. Van ${t.from} naar ${t.to}, ${t.via.length ? 'langs je eigen weg, ' : ''}meestal ${Math.round(t.usual / 60)} min.`}><div className="link">{t.next && <button type="button" aria-label={`Eén keer een andere tijd voor ${t.name}`} onClick={() => { start(null); setOnce(t.id); }}>Eén keer anders</button>}<button type="button" aria-label={`Wijzig ${t.name}`} onClick={() => start(t.id)}>Wijzig</button></div></Row>))}
      {(demo || list.length > 0) && (
        <Row name="Geluid bij vertrek" note="Alleen op dit scherm, één keer als iemand weg moet. Tik na het openen van WattF een keer op het scherm, anders houdt de browser het geluid tegen.">
          <div className="link"><button type="button" onClick={ring}>Luister</button><Toggle name="Geluid bij vertrek" on={loud} wish={null} tap={(on) => { sound.set(on); setLoud(on); }} /></div>
        </Row>
      )}
    </>
  );
}

const LONG = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];

const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
/** "vandaag", "morgen" or the day of the week. Never more than a week ahead. */
const dayName = (day: string) => (day === localDate(Date.now()) ? 'vandaag' : day === localDate(startOfDay(Date.now(), 1) + 12 * 3_600_000) ? 'morgen' : LONG[weekday(day) - 1]!);

/** Another time for the next time only. The usual time comes back by itself. */
function OnceForm({ trip, next: { day, at, usual }, wrong, busy, send, close }: { trip: Known; next: Next; wrong: string | null; busy: boolean; send: (wish: Parameters<typeof saveTrip>[0]) => Promise<void>; close: () => void }) {
  const [time, setTime] = useState(hhmm(at)), [h, m] = time.split(':').map(Number), typed = time ? h! * 60 + m! : null;
  const save = (to: number | null) => void send({ once: { id: trip.id, day, at: to } });
  return (
    <form className="trip once" aria-label="Eén keer een andere tijd" onSubmit={(e) => { e.preventDefault(); save(typed); }}>
      <fieldset>
        <legend>{`Hoe laat moet ${trip.name} er ${dayName(day)} zijn?`}</legend>
        <div className="who">
          {([[60, '1 uur eerder'], [30, '30 min eerder'], [0, 'Gewone tijd']] as const).filter(([less]) => usual - less >= 180).map(([less, text]) => (
            <button key={less} type="button" disabled={busy} aria-pressed={at === usual - less} onClick={() => save(less ? usual - less : null)}>{text}<span>{hhmm(usual - less)}</span></button>
          ))}
        </div>
      </fieldset>
      <label className="field small">Andere tijd<input type="time" min="03:00" value={time} onChange={(e) => setTime(e.target.value)} /></label>
      <p>Daarna geldt vanzelf weer de gewone tijd.</p>
      {wrong && <p role="alert">{wrong}</p>}
      <div className="link">
        <button type="submit" className="main" disabled={busy || typed == null || typed === at}>Bewaar</button>
        <button type="button" className="plain" onClick={close}>Annuleer</button>
      </div>
    </form>
  );
}

function TripForm({ trip, family, wrong, busy, send, close }: { trip: Known | null; family: string[]; wrong: string | null; busy: boolean; send: (wish: Parameters<typeof saveTrip>[0]) => Promise<void>; close: () => void }) {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  // a trip may have a name that is not in the family, and keeps it
  const known = family.find((n) => trip && same(n, trip.name)), people = trip && !known ? [...family, trip.name] : family;
  const [name, setName] = useState(known ?? trip?.name ?? (family.length === 1 ? family[0]! : '')), [from, setFrom] = useState(trip?.from ?? ''), [to, setTo] = useState(trip?.to ?? ''), [sure, setSure] = useState(false);
  // the addresses that WattF knows, and the points on the map that go with them
  const [start, setStart] = useState<string | null>(null), [end, setEnd] = useState<string | null>(null), [via, setVia] = useState(trip?.via ?? []);
  const [times, setTimes] = useState<Record<string, string>>(Object.fromEntries(Object.entries(trip?.times ?? {}).map(([d, at]) => [d, hhmm(at)])));
  // the first time that someone fills in counts for every day, until another day gets its own
  const [leader, setLeader] = useState<number | null>(null), [apart, setApart] = useState(trip != null);
  const chosen = Object.keys(times).map(Number), whole = name.trim() && from.trim().length > 1 && to.trim().length > 1 && chosen.length > 0 && chosen.every((d) => times[d]);
  const pick = (d: number) => { const { [d]: had, ...rest } = times; setTimes(had == null ? { ...times, [d]: chosen.length ? times[leader ?? chosen[0]!] ?? times[chosen[0]!]! : '' } : rest); };
  const set = (d: number, at: string) => {
    if (!apart && (leader == null || leader === d)) { setLeader(d); setTimes(Object.fromEntries(chosen.map((x) => [x, at]))); } else { setApart(true); setTimes({ ...times, [d]: at }); }
  };
  return (
    <form className="trip" aria-label="Vertrek" onSubmit={(e) => { e.preventDefault(); void send({ save: { id: trip?.id ?? null, name: name.trim(), from: from.trim(), to: to.trim(), via, times: Object.fromEntries(chosen.map((d) => { const [h, m] = times[d]!.split(':').map(Number); return [d, h! * 60 + m!]; })) } }); }}>
      {family.length ? (
        <fieldset>
          <legend>Wie?</legend>
          <div className="who">{people.map((n) => <button key={n} type="button" aria-pressed={n === name} onClick={() => setName(n)}>{n}</button>)}</div>
        </fieldset>
      ) : <label className="field small ask">Wie?<input type="text" maxLength={14} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>}
      <Address label="Waar vertrek je?" value={from} set={(text) => { setFrom(text); setVia([]); }} settle={setStart} />
      <Address label="Waar moet je zijn?" value={to} set={(text) => { setTo(text); setVia([]); }} settle={setEnd} />
      {start && end && start !== end && <RouteMap key={`${start} ${end}`} from={start} to={end} via={via} setVia={setVia} />}
      <fieldset>
        <legend>Op welke dagen?</legend>
        <div className="week">{DAYS.map((d, i) => <button key={d} type="button" aria-label={LONG[i]} aria-pressed={i + 1 in times} onClick={() => pick(i + 1)}>{d}</button>)}</div>
      </fieldset>
      {chosen.length > 0 && (
        <fieldset>
          <legend>Hoe laat moet je er zijn?</legend>
          <div className="times">{chosen.map((d) => <label key={d} className="field">{LONG[d - 1]}<input type="time" min="03:00" value={times[d]} onChange={(e) => set(d, e.target.value)} /></label>)}</div>
          <p>WattF rekent uit hoe laat je dan weg moet.</p>
        </fieldset>
      )}
      {wrong && <p role="alert">{wrong}</p>}
      <div className="link">
        <button type="submit" className="main" disabled={busy || !whole}>{busy ? 'Route zoeken' : 'Bewaar'}</button>
        <button type="button" className="plain" onClick={close}>Annuleer</button>
        {trip && <button type="button" className="plain" disabled={busy} onClick={() => (sure ? void send({ remove: trip.id }) : setSure(true))}>{sure ? 'Zeker weten?' : 'Wis'}</button>}
      </div>
    </form>
  );
}

/** An address to pick from a list while typing. What is typed in full without picking is looked up when saving. */
function Address({ label, value, set, settle }: { label: string; value: string; set: (value: string) => void; /** The address as soon as WattF knows it, null while typing. */ settle: (known: string | null) => void }) {
  const [picked, setPicked] = useState(value), [hits, setHits] = useState<string[]>([]), [here, setHere] = useState(false);
  const text = value.trim(), done = !!text && (value === picked || hits.includes(text)), names = here && !done && text.length > 2 ? hits : [];
  useEffect(() => {
    if (done || text.length < 3) return;
    const stop = new AbortController(), wait = setTimeout(async () => {
      const found = await suggestPlaces(text, stop.signal);
      if (!stop.signal.aborted) setHits(found);
    }, 300);
    return () => { clearTimeout(wait); stop.abort(); };
  }, [text, done]);
  useEffect(() => settle(done ? text : null), [settle, done, text]);
  return (
    <div className="address" onFocus={() => setHere(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHere(false); }}>
      <label className="field ask">{label}<input type="text" maxLength={120} autoComplete="off" spellCheck={false} placeholder="Begin met de straat" value={value} onChange={(e) => { set(e.target.value); if (e.target.value.trim().length < 3) setHits([]); }} />
        {done && <Check />}</label>
      {names.length > 0 && (
        <div className="hits" role="group" aria-label="Gevonden adressen">
          <p>Tik op het goede adres. Staat het er niet bij? Typ dan ook het nummer en de plaats.</p>
          {names.map((name) => {
            const [first, ...rest] = [...new Set(name.split(', '))];
            // keeps the focus in the field, or the list would leave before the tap counts
            return <button key={name} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setPicked(name); set(name); setHits([]); }}><strong>{first}</strong><span>{rest.join(', ')}</span></button>;
          })}
        </div>
      )}
    </div>
  );
}
