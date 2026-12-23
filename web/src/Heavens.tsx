import { useEffect, useRef, useState } from 'react';
import { heavensAt, type Heavens, type Light, type Name, type Spot } from '../../shared/heavens.ts';
import { clock } from '../../shared/format.ts';
import type { State } from '../../shared/types.ts';
import { Moon } from './Moon.tsx';
import { momentAt, starlight } from './Sky.tsx';

const TINT: Record<Name, string> = { Maan: '#e9edf6', Venus: '#ffffff', Jupiter: '#ffe6bd', Mars: '#ff9466', Saturnus: '#f1d794', Mercurius: '#d5d2cc' };
const SIZE: Record<Name, number> = { Maan: 10, Venus: 4.5, Jupiter: 4.2, Mars: 3.4, Saturnus: 3, Mercurius: 2.4 };
/** The panel closes by itself, so the screen on the wall goes back to the costs. */
const IDLE = 60_000, STEP = 5 * 60_000;

let last: { at: number; heavens: Heavens | null } | undefined;
/** Only on a clear night, and never next to bad weather. The sky hardly moves in five minutes. */
export function heavensNow(state: State): Heavens | null {
  const moment = momentAt(state, null);
  if (starlight(moment) < 0.3 || state.outside.some((w) => w.severe)) return null;
  const at = Math.floor(moment.date / STEP) * STEP;
  if (last?.at !== at) last = { at, heavens: heavensAt(at) };
  return last.heavens;
}

const Star = () => <path d="M12 3c.8 5.600 3.400 8.200 9 9-5.600.8-8.200 3.400-9 9-.8-5.600-3.400-8.200-9-9 5.600-.8 8.200-3.400 9-9z" />;

export function HeavenLine({ heavens, open }: { heavens: Heavens; open: () => void }) {
  return (
    <button type="button" className="skyline" onClick={open}>
      <svg aria-hidden="true" viewBox="0 0 24 24" style={{ fill: heavens.about ? TINT[heavens.about] : '#fff' }}><Star /></svg>
      {heavens.line}
      <svg className="more" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" /></svg>
    </button>
  );
}

const W = 340, GROUND = 138;
/** Seen with your back to the north: east on the left, west on the right. */
const place = ({ azimuth, altitude }: Spot) => ({ x: W / 2 + ((azimuth - 180) / 140) * (W / 2), y: GROUND - altitude * 1.75 });

/** The moon is drawn much larger than it is, so a planet right next to it is moved just clear of it. */
function besideMoon(lights: Light[]) {
  const moon = lights.find((l) => l.name === 'Maan'), m = moon && place(moon);
  return lights.map((l) => {
    const p = place(l), dx = p.x - (m?.x ?? 0), dy = p.y - (m?.y ?? 0), far = Math.hypot(dx, dy), least = SIZE.Maan + SIZE[l.name] + 5;
    return !m || l === moon || far >= least ? { l, ...p } : { l, x: m.x + (far ? dx / far : 1) * least, y: m.y + (far ? dy / far : 0) * least };
  });
}

function Chart({ lights, chosen, date, falling, pick }: { lights: Light[]; chosen: Light | undefined; date: number; falling: boolean; pick: (name: Name) => void }) {
  return (
    <svg className="chart" viewBox={`0 0 ${W} 164`} role="img" aria-label={lights.map((l) => l.title).join(' ')}>
      {chosen && <polyline points={chosen.path.map((p) => { const { x, y } = place(p); return `${x.toFixed(1)},${y.toFixed(1)}`; }).join(' ')} />}
      {falling && <g className="falling"><path d="M206 18l-34 21" /><path d="M118 52l-26 16" /><path d="M268 58l-22 14" /></g>}
      {besideMoon(lights).map(({ l, x, y }) => {
        const on = l === chosen;
        return (
          <g key={l.name} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} fill={TINT[l.name]} onClick={() => pick(l.name)}>
            <circle r="16" opacity="0" />
            {on && <circle r={SIZE[l.name] + 6} opacity="0.2" />}
            {l.name === 'Maan' ? <Moon date={date} r={SIZE.Maan} /> : <circle r={SIZE[l.name]} />}
          </g>
        );
      })}
      <path className="soil" d={`M-400 ${GROUND + 2}Q-100 ${GROUND - 3} ${W / 2} ${GROUND}T${W + 400} ${GROUND}V200H-400Z`} />
      {([['Oost', 90], ['Zuid', 180], ['West', 270]] as const).map(([word, azimuth]) => <text key={word} x={place({ azimuth, altitude: 0 }).x} y="156">{word}</text>)}
    </svg>
  );
}

function howFar(km: number): string {
  const nl = (n: number, digits: number) => n.toLocaleString('nl-NL', { maximumSignificantDigits: digits });
  return km < 1e6 ? `${nl(km, 3)} km` : `${nl(km / 1e6, 3)} miljoen km`;
}
function lightTime(km: number): string {
  const seconds = km / 299_792.458, minutes = Math.round(seconds / 60);
  return seconds < 60 ? `${seconds.toFixed(1).replace('.', ',')} seconden` : minutes < 60 ? `${minutes} ${minutes === 1 ? 'minuut' : 'minuten'}` : `${Math.floor(minutes / 60)} uur en ${minutes % 60} min`;
}

export function HeavenPanel({ heavens, date, close }: { heavens: Heavens; date: number; close: () => void }) {
  const { lights, about } = heavens;
  const [picked, pick] = useState<Name | null>(about);
  const panel = useRef<HTMLElement>(null);
  // on a phone the words would stay below the edge
  useEffect(() => { panel.current?.scrollIntoView({ block: 'nearest' }); }, []);
  // what has set in the meantime cannot stay chosen
  const chosen = lights.find((l) => l.name === picked), main = !chosen || picked === about;
  useEffect(() => { const timer = setTimeout(close, IDLE); return () => clearTimeout(timer); }, [close, picked]);
  return (
    <section className="advice ask gaze" ref={panel}>
      <header>Nu aan de hemel<button type="button" className="close" aria-label="Sluiten" onClick={close}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
      <Chart lights={lights} chosen={chosen} date={date} falling={!about} pick={pick} />
      <div className="tries">
        {!about && <button type="button" aria-pressed={!chosen} onClick={() => pick(null)}>Vallende sterren</button>}
        {lights.map((l) => <button key={l.name} type="button" aria-pressed={l === chosen} onClick={() => pick(l.name)}>{l.name}</button>)}
      </div>
      <div className="told" aria-live="polite">
        <h1>{main ? heavens.title : chosen.title}</h1>
        <p>{main ? heavens.text : chosen.text}</p>
        {chosen && <dl>
          {Number.isFinite(chosen.until) && <div><dt>Te zien tot</dt><dd>{clock(chosen.until)}</dd></div>}
          <div><dt>Afstand</dt><dd>{howFar(chosen.distance)}</dd></div>
          <div><dt>Licht onderweg</dt><dd>{lightTime(chosen.distance)}</dd></div>
          {chosen.constellation && <div><dt>Sterrenbeeld</dt><dd>{chosen.constellation}</dd></div>}
        </dl>}
      </div>
    </section>
  );
}
