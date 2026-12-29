import { useState } from 'react';
import { DAYS } from '../../shared/trips.ts';
import type { Trips } from '../../shared/types.ts';
import { ring, sound } from './bell.ts';
import { Row } from './Settings.tsx';
import { saveTrip } from './source.ts';
import { Toggle } from './Toggle.tsx';

const STEPS = 'https://github.com/95gmnmg668-creator/WattF/blob/main/docs/vertrek.md';
type Known = Trips['list'][number];

const time = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Who has to be where, on which days and how late, and whether this screen makes a sound. */
export function TripRows({ trips: { key, list }, demo, refresh }: { trips: Trips; demo: boolean; refresh: () => void }) {
  const [typed, setTyped] = useState(''), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), [open, setOpen] = useState<number | 'new' | null>(null), [loud, setLoud] = useState(sound.on);
  const send = async (wish: Parameters<typeof saveTrip>[0]) => {
    setBusy(true);
    const problem = await saveTrip(wish);
    setBusy(false); setWrong(problem); setSure(false);
    if (!problem) { setTyped(''); setOpen(null); refresh(); }
  };
  const start = (which: typeof open) => { setWrong(null); setSure(false); setOpen(which); };
  return (
    <>
      {!demo && (
        <Row name="Op tijd vertrekken" also="werk file verkeer" note={(open == null && wrong) || (key && !list.length ? <span className="good" role="status"><Tick />Sleutel goedgekeurd. Voeg nu een vertrek toe.</span> : key ? 'WattF rekent met de drukte op de weg. TomTom ziet je route op zo’n honderd meter nauwkeurig, geen namen.' : 'WattF zegt wanneer je weg moet om op tijd te komen. Voor de drukte op de weg is een gratis sleutel van TomTom nodig.')}>
          <div className="link">
            {!key && <input className="name" type="text" aria-label="Sleutel van TomTom" placeholder="Sleutel" autoComplete="off" spellCheck={false} value={typed} onChange={(e) => { setTyped(e.target.value); setWrong(null); }} />}
            {!key && <button type="button" disabled={busy || !typed.trim()} onClick={() => void send({ key: typed.trim() })}>{busy ? 'Even kijken' : 'Bewaar'}</button>}
            {!key && <a href={STEPS} target="_blank" rel="noreferrer">Stappen</a>}
            {key && open !== 'new' && <button type="button" onClick={() => start('new')}>Voeg toe</button>}
            {key && open == null && <button type="button" disabled={busy} onClick={() => (sure ? void send({ key: null }) : setSure(true))}>{sure ? 'Alles wissen?' : 'Ontkoppel'}</button>}
          </div>
        </Row>
      )}
      {open === 'new' && <TripForm trip={null} wrong={wrong} busy={busy} send={send} close={() => start(null)} />}
      {list.map((t) => (open === t.id ? <TripForm key={t.id} trip={t} wrong={wrong} busy={busy} send={send} close={() => start(null)} />
        : <Row key={t.id} also="op tijd vertrekken" name={`${t.name}, ${time(t.arrive)}`} note={`${t.days.length === 7 ? 'Elke dag' : t.days.map((d) => DAYS[d - 1]).join(', ')}. Van ${t.from} naar ${t.to}, meestal ${Math.round(t.usual / 60)} min.`}><div className="link"><button type="button" aria-label={`Wijzig ${t.name}`} onClick={() => start(t.id)}>Wijzig</button></div></Row>))}
      {(demo || list.length > 0) && (
        <Row name="Geluid bij vertrek" note="Alleen op dit scherm, één keer als iemand weg moet. Tik na het openen van WattF een keer op het scherm, anders houdt de browser het geluid tegen.">
          <div className="link"><button type="button" onClick={ring}>Luister</button><Toggle name="Geluid bij vertrek" on={loud} wish={null} tap={(on) => { sound.set(on); setLoud(on); }} /></div>
        </Row>
      )}
    </>
  );
}

const Tick = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const LONG = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];

function TripForm({ trip, wrong, busy, close }: { trip: Known | null; wrong: string | null; busy: boolean; send: (wish: Parameters<typeof saveTrip>[0]) => Promise<void>; close: () => void }) {
  const [name, setName] = useState(trip?.name ?? ''), [from, setFrom] = useState(trip?.from ?? ''), [to, setTo] = useState(trip?.to ?? ''), [sure, setSure] = useState(false);
  const [times, setTimes] = useState<Record<number, string>>(Object.fromEntries((trip?.days ?? []).map((d) => [d, time(trip!.arrive)])));
  // the first time that someone fills in counts for every day, until another day gets its own
  const [leader, setLeader] = useState<number | null>(null), [apart, setApart] = useState(trip != null);
  const chosen = Object.keys(times).map(Number), whole = name.trim() && from.trim().length > 1 && to.trim().length > 1 && chosen.length > 0 && chosen.every((d) => times[d]);
  const pick = (d: number) => { const { [d]: had, ...rest } = times; setTimes(had == null ? { ...times, [d]: chosen.length ? times[leader ?? chosen[0]!] ?? times[chosen[0]!]! : '' } : rest); };
  const set = (d: number, at: string) => {
    if (!apart && (leader == null || leader === d)) { setLeader(d); setTimes(Object.fromEntries(chosen.map((x) => [x, at]))); } else { setApart(true); setTimes({ ...times, [d]: at }); }
  };
  return (
    <form className="trip" aria-label="Vertrek" onSubmit={(e) => { e.preventDefault(); }}>
      <label className="field small">Wie<input type="text" maxLength={14} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field">Van<input type="text" maxLength={120} autoComplete="off" placeholder="Straat, nummer en plaats" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="field">Naar<input type="text" maxLength={120} autoComplete="off" placeholder="Straat, nummer en plaats" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      <fieldset>
        <legend>Op welke dagen?</legend>
        <div className="week">{DAYS.map((d, i) => <button key={d} type="button" aria-label={LONG[i]} aria-pressed={i + 1 in times} onClick={() => pick(i + 1)}>{d}</button>)}</div>
      </fieldset>
      {chosen.length > 0 && (
        <fieldset>
          <legend>Hoe laat moet je er zijn?</legend>
          <div className="times">{chosen.map((d) => <label key={d} className="field">{LONG[d - 1]}<input type="time" value={times[d]} onChange={(e) => set(d, e.target.value)} /></label>)}</div>
          <p>WattF rekent uit hoe laat je dan weg moet.</p>
        </fieldset>
      )}
      {wrong && <p role="alert">{wrong}</p>}
      <div className="link">
        <button type="submit" className="main" disabled={busy || !whole}>{busy ? 'Route zoeken' : 'Bewaar'}</button>
        <button type="button" className="plain" onClick={close}>Annuleer</button>
        {trip && <button type="button" className="plain" onClick={() => setSure(!sure)}>{sure ? 'Zeker weten?' : 'Wis'}</button>}
      </div>
    </form>
  );
}
