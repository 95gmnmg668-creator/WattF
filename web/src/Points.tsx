import { useState } from 'react';
import { clock, dayName } from '../../shared/format.ts';
import { startOfDay } from '../../shared/time.ts';
import { ENOUGH, type Chore, type Points } from '../../shared/points.ts';
import { Face } from './Face.tsx';
import { Panel } from './Panel.tsx';
import type { Praise } from './praise.ts';

export type PointTap = { name: string; chore: Chore; day?: string } | { remove: number };
const DID: Record<Chore, string> = { bin: 'kliko buiten', back: 'kliko binnen', dishes: 'vaatwasser' };

/** "16:10", "gisteren" or "maandag": never longer ago than this week. */
const when = (at: number, now: number) => (at >= startOfDay(now) ? clock(at) : dayName(at, now));

/** A compliment, then who it was, then the point. Goes away by itself. */
export function Credits({ praise, points, tap, stay, end }: { praise: Praise; points: Points; tap: (tap: PointTap) => void; stay: () => void; end: () => void }) {
  // `after`: the newest point before this one, so an older point never looks like the new one
  const [step, setStep] = useState<{ who: true } | { name: string; after: number } | null>(null);
  const go = (to: typeof step) => { stay(); setStep(to); };
  const { names, crowned, week, recent } = points;
  if (step && 'name' in step) {
    const given = recent.find((p) => p.id > step.after && p.name === step.name && p.chore === praise.chore);
    // nothing is said before WattF has it
    if (!given) return <div className="finish credits" role="status"><Face mood="trots" /><p>{praise.text}.</p></div>;
    return (
      <div className="finish credits" role="status">
        <Face mood="trots" />
        {crowned?.id === given.id
          ? <p>{step.name}, jij bent de {crowned.beat ? 'nieuwe' : 'eerste'} klikomaster.{crowned.beat && <span>{crowned.beat} is verslagen en mag in schaamte de aftocht blazen.</span>}</p>
          : given.bonus ? <p>{step.name} krijgt een bonuspunt.<span>Buiten gezet en weer binnengehaald. Dat maakt {week.find((w) => w.name === step.name)!.count} deze week.</span></p>
          : <p>Punt voor {step.name}.<span>Dat is nummer {week.find((w) => w.name === step.name)!.count} deze week.</span></p>}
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

export function PointPanel({ points: { week, master, recent }, now, tap, close }: { points: Points; now: number; tap: (tap: PointTap) => void; close: () => void }) {
  const most = Math.max(1, ...week.map((w) => w.count));
  return (
    <Panel name="Punten" title="Punten deze week" close={close}>
      <ul className="score">{week.map((w) => <li key={w.name}><span>{w.name}</span><i style={{ width: `${(w.count / most) * 100}%` }} /><strong>{w.count}</strong></li>)}</ul>
      <p className="master">{master ? <><strong>{master.name} is de klikomaster</strong>{master.count} punten met de kliko</> : <><strong>Nog geen klikomaster</strong>Dat kan vanaf {ENOUGH} punten met de kliko</>}</p>
      {recent.length > 0 && <ul className="given">{recent.map((p) => <li key={p.id}><p>{p.name}, {DID[p.chore]}<span>{when(p.at, now)}{p.bonus && ', met bonuspunt'}</span></p><button type="button" aria-label={`Haal punt van ${p.name} weg, ${DID[p.chore]}`} onClick={() => tap({ remove: p.id })}>Haal weg</button></li>)}</ul>}
    </Panel>
  );
}
