import { useState } from 'react';
import { euro } from '../../shared/format.ts';
import type { Device, PriceSlot, State } from '../../shared/types.ts';
import type { Learn, Name } from './api.ts';
import { Meter, watts } from './Learning.tsx';

const MINUTE = 60_000, LONGEST = 20;
/** From here on it stands out enough on the meter to recognise it later. */
const BIG = 300;

/** An estimate, so not more precise than it is. */
export const about = (n: number) => `± ${watts(n, n < 100 ? 5 : n < BIG ? 10 : 50)}`;
export const recognisable = (n: number) => n >= BIG;

const cents = (n: number) => (n > 0 && n < 0.005 ? 'Minder dan €0,01' : euro(n));
const taken = (state: State, name: string, id?: string) => state.devices.some((d) => d.id !== id && d.name.toLowerCase() === name.trim().toLowerCase());

function Figures({ takes, label, prices, now, always }: { takes: number; label: string; prices: PriceSlot[]; now: number; /** Also what a whole day costs. */ always: boolean }) {
  const price = prices.find((p) => p.start <= now && now < p.end), kw = takes / 1000;
  return (
    <p className="figures">
      <span><strong>{about(takes)}</strong>{label}</span>
      {price && <span><strong>{cents(kw * price.buy)}</strong>per uur, tarief van nu</span>}
      {price && always && <span><strong>{cents(kw * 24 * (prices.reduce((n, p) => n + p.buy, 0) / prices.length))}</strong>per dag, als het altijd aan staat</span>}
    </p>
  );
}

/** Gives it a name, and WattF begins to measure at once. */
export function NewAppliance({ state, add }: { state: State; add: (name: string) => Promise<void> }) {
  const [name, setName] = useState(''), [busy, setBusy] = useState(false), twice = taken(state, name), able = /[a-z0-9]/i.test(name.normalize('NFD')) && !twice;
  return (
    <form className="learning" onSubmit={(e) => { e.preventDefault(); if (!able || busy) return; setBusy(true); void add(name.trim()).finally(() => setBusy(false)); }}>
      <label className="field">Hoe heet het?<input type="text" maxLength={LONGEST} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} /></label>
      {twice && <p role="alert">Die naam staat er al bij.</p>}
      <button type="submit" disabled={!able || busy}>Voeg toe en meet</button>
    </form>
  );
}

function recordingText({ recognise }: Device, now: number): { title: string; text: string; big: boolean } {
  const { begun, freeAt, stage, doubt, measuring } = recognise!.recording!, seen = measuring?.seen;
  if (begun != null || (seen && !seen.off && seen.watts >= BIG)) {
    if (doubt) return { big: true, title: 'Er ging nog iets groots aan', text: 'WattF weet niet zeker welke van de twee dit is. Stop en meet liever opnieuw.' };
    if (stage === 'enough') return { big: true, title: 'Genoeg gezien', text: 'Je kunt stoppen. Laat je het zo, dan stopt WattF vanzelf.' };
    const left = freeAt == null ? 7 : Math.ceil((freeAt - now) / MINUTE);
    return { big: true, title: 'Gemeten', text: `Laat hem 20 minuten aan, dan leert WattF hem ook herkennen. Alles mag weer aan${left > 0 ? ` na ${left} ${left === 1 ? 'minuut' : 'minuten'}` : ''}.` };
  }
  if (!measuring?.ready) return { big: false, title: 'Wacht nog even', text: 'WattF kijkt eerst wat het huis nu gebruikt.' };
  if (!seen) return { big: false, title: 'Zet hem nu aan', text: 'Zet even niets anders aan of uit.' };
  if (seen.off) return { big: false, title: 'Zet hem nog eens aan', text: 'WattF is nog niet zeker. Zet hem na een halve minuut weer uit.' };
  return { big: false, title: 'Zet hem nu weer uit', text: 'Dan weet WattF zeker dat hij het was.' };
}

/** An appliance that someone added by name: what it takes and costs, and what can be done with it. */
export function OwnAppliance({ device, state, busy, act, change, remove }: { device: Device; state: State; /** Another appliance is being recorded. */ busy: boolean; act: (action: Learn) => void; change: (what: Name) => void; remove: () => void }) {
  const { recording, recordings, result, last } = device.recognise!, takes = device.own!.watts, { now, prices } = state, label = device.name.toLowerCase();
  if (recording) {
    const { title, text, big } = recordingText(device, now), { line } = recording, own = recording.watts;
    return (
      <div className="learning">
        <div role="status"><h2><i aria-hidden="true" />{title}</h2><p>{text}</p></div>
        {own != null ? <Figures takes={own} label={label} prices={prices} now={now} always={false} /> : <p className="figures"><span><strong>{line.length ? watts(line.at(-1)!.watts) : 'Even wachten'}</strong>hele huis nu</span></p>}
        <Meter trace={recording} label={`${label} aan`} />
        <button type="button" className="second" onClick={() => act(big ? 'stop' : 'cancel')}>{big ? 'Stop, dit is genoeg' : 'Later meten'}</button>
      </div>
    );
  }
  const small = takes != null && !recognisable(takes);
  const text = result === 'nothing' ? 'WattF zag niets aan- of uitgaan. Onder ongeveer 20 watt lukt het niet.'
    : result === 'mixed' ? 'In het begin ging er nog iets groots aan. Meet liever opnieuw.'
    : recordings ? `WattF herkent hem aan ${recordings === 1 ? 'één opname' : `${recordings} opnames`}. Het blijft een schatting.`
    : takes == null ? 'Nog niet gemeten.'
    : small ? 'Te klein om later op de meter te herkennen. Wat het kost, blijft hier staan.'
    : 'Hij was te kort aan om te leren herkennen. Dat kan als hij 20 minuten aan blijft.';
  return (
    <>
      <div className="learning">
        <div role="status">{result && result !== 'nothing' && <h2>Gemeten</h2>}<p>{text}</p></div>
        {takes != null && <Figures takes={takes} label="als hij aan staat" prices={prices} now={now} always={small} />}
        {last && result && !small && <Meter trace={last} label={`${label} aan`} />}
        <div className="choices">
          {result && result !== 'nothing' && <button type="button" onClick={() => act('seen')}>Klaar</button>}
          {!busy && <button type="button" className={result && result !== 'nothing' ? 'second' : undefined} onClick={() => act('start')}>{takes == null ? 'Meet nu' : 'Meet opnieuw'}</button>}
        </div>
        {busy && <p>Meten kan zodra de andere opname klaar is.</p>}
      </div>
      {(!result || result === 'nothing') && <Manage key={device.id} device={device} state={state} change={change} remove={remove} />}
    </>
  );
}

function Manage({ device, state, change, remove }: { device: Device; state: State; change: (what: Name) => void; remove: () => void }) {
  const [name, setName] = useState(device.name), [asking, ask] = useState(false), twice = taken(state, name, device.id);
  const save = () => { if (!name.trim()) setName(device.name); else if (!twice && name.trim() !== device.name) change({ device: device.id, name: name.trim() }); };
  return (
    <div className="learning">
      <label className="field">Naam<input type="text" maxLength={LONGEST} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></label>
      {twice && <p role="alert">Die naam staat er al bij.</p>}
      {!asking ? <button type="button" className="second" onClick={() => ask(true)}>Haal weg</button> : <>
        <p>De metingen gaan ook weg.</p>
        <div className="choices"><button type="button" onClick={remove}>Haal weg</button><button type="button" className="second" onClick={() => ask(false)}>Toch niet</button></div>
      </>}
    </div>
  );
}
