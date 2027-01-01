import { useState, type CSSProperties } from 'react';
import { clock, dayName } from '../../shared/format.ts';
import { startOfDay } from '../../shared/time.ts';
import { chase, cheer, ENOUGH, heldFor, type Chore, type Points } from '../../shared/points.ts';
import { Face } from './Face.tsx';
import { Panel } from './Panel.tsx';
import type { Praise } from './praise.ts';

export type PointTap = { name: string; chore: Chore; day?: string } | { remove: number };
const DID: Record<Chore, string> = { bin: 'kliko buiten', back: 'kliko binnen', dishes: 'vaatwasser' };

/** "16:10", "gisteren" or "maandag": never longer ago than this week. */
const when = (at: number, now: number) => (at >= startOfDay(now) ? clock(at) : dayName(at, now));

/** A compliment, then who it was, then the point. Goes away by itself. */
export function Credits({ praise, points, now, tap, stay, end }: { praise: Praise; points: Points; now: number; tap: (tap: PointTap) => void; stay: () => void; end: () => void }) {
  // `after`: the newest point before this one, so an older point never looks like the new one
  const [step, setStep] = useState<{ who: true } | { name: string; after: number } | null>(null);
  const go = (to: typeof step) => { stay(); setStep(to); };
  const { names, crowned, week, recent } = points;
  if (step && 'name' in step) {
    const given = recent.find((p) => p.id > step.after && p.name === step.name && p.chore === praise.chore);
    // nothing is said before WattF has it
    if (!given) return <div className="finish credits" role="status"><Face mood="trots" /><p>{praise.text}.</p></div>;
    const race = praise.chore === 'dishes' ? { title: `Punt voor ${step.name}.`, text: `Dat is nummer ${week.find((w) => w.name === step.name)!.count} deze week.` } : cheer(points, step.name, now);
    return (
      <div className="finish credits" role="status">
        <Face mood="trots" />
        {crowned?.id === given.id
          ? <p>{step.name}, jij bent de {crowned.beat ? 'nieuwe' : 'eerste'} klikomaster.{crowned.beat && <span>{crowned.beat} is verslagen en mag in schaamte de aftocht blazen.</span>}</p>
          : <p>{given.bonus ? `${step.name} krijgt een bonuspunt.` : race.title}<span>{race.text}</span></p>}
        <div className="taps"><button type="button" className="second" onClick={() => { tap({ remove: given.id }); go({ who: true }); }}>Toch niet</button></div>
      </div>
    );
  }
  if (step) return (
    <div className="finish credits" role="status">
      {names.length ? <p>Wie was het?</p> : <p>Wie horen er bij jullie?<span>Vul de namen in bij Instellingen, Gezin.</span></p>}
      <div className="taps">
        {names.map((name) => <button key={name} type="button" className="second" onClick={() => { tap({ name, chore: praise.chore, day: praise.day }); go({ name, after: recent[0]?.id ?? 0 }); }}>{name}</button>)}
        {!names.length && <button type="button" className="second" onClick={end}>Oké</button>}
      </div>
    </div>
  );
  return (
    <div className="finish credits" role="status">
      <Face mood="trots" />
      <p>{praise.text}.</p>
      <div className="taps"><button type="button" onClick={() => go({ who: true })}>Ik wil de credits</button></div>
    </div>
  );
}

export function CupButton({ open }: { open: () => void }) {
  return <button type="button" className="cup" aria-label="Punten" onClick={open}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 15v4M8 20h8" /></svg></button>;
}

/** The whole screen for whoever beats someone for the first time. */
export const Honour = ({ name }: { name: string }) => (
  <div className="honour">
    <svg aria-hidden="true" viewBox="0 -14 40 64"><path d="M27.5 17l8-2-2.8 29.4a2 2 0 0 1-1.2 1.6L25.6 49z" fill="#252830" /><path d="M4.8 17h23l-1.7 30.2A2 2 0 0 1 24.1 49H9.4a2 2 0 0 1-2-1.8z" fill="#4a505c" /><path d="M29 14.6l8.2-2.4v3.2L29 18z" fill="#31353f" /><path d="M3 14.6h26V18H4a1 1 0 0 1-1-1z" fill="#5b6270" /><path d="M29 12.2l8.2-2.7v2.9L29 15zM3 12.2h26V15H3.6a.6.6 0 0 1-.6-.6z" fill="#569a69" /><path d="M3 12.2l6.6-6a2 2 0 0 1 1.3-.5h21.6a2 2 0 0 1 1.4.6l3.3 3.2-8.2 2.7z" fill="#7cb98c" /><path d="M10 6V-7l6 5.5L22-10l6 8.5L34-7V6z" fill="#ffd980" /><path d="M10 6h24" stroke="#e9b84c" strokeWidth="2.4" /></svg>
    {/* a long name still has to fit */}
    <p style={{ '--letters': Math.max(4, name.length) } as CSSProperties}>{name}<span>is de nieuwe klikomaster</span></p>
  </div>
);

export function PointPanel({ points, now, tap, close }: { points: Points; now: number; tap: (tap: PointTap) => void; close: () => void }) {
  const { week, master, recent, bins } = points, best = bins[0];
  const most = Math.max(1, ...week.map((w) => w.count));
  return (
    <Panel name="Punten" title="Punten deze week" close={close}>
      <ul className="score">{week.map((w) => <li key={w.name}><span>{w.name}</span><i style={{ width: `${(w.count / most) * 100}%` }} /><strong>{w.count}</strong></li>)}</ul>
      <p className="master">{master ? <><strong>{master.name} is de klikomaster</strong>{[`${master.count} punten met de kliko.`, heldFor(master.since, now), chase(points)].filter(Boolean).join(' ')}</> : <><strong>Nog geen klikomaster</strong>{best?.count ? `${best.name} heeft er ${best.count}, vanaf ${ENOUGH} ben je het.` : `Dat kan vanaf ${ENOUGH} punten met de kliko.`}</>}</p>
      {recent.length > 0 && <ul className="given">{recent.map((p) => <li key={p.id}><p>{p.name}, {DID[p.chore]}<span>{when(p.at, now)}{p.bonus && ', met bonuspunt'}</span></p><button type="button" aria-label={`Haal punt van ${p.name} weg, ${DID[p.chore]}`} onClick={() => tap({ remove: p.id })}>Haal weg</button></li>)}</ul>}
    </Panel>
  );
}
