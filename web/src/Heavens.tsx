import { useEffect, useState } from 'react';
import { heavensAt, moonsOfJupiter, skyAbove, type Heavens, type Light, type Name, type Spot } from '../../shared/heavens.ts';
import { clock } from '../../shared/format.ts';
import type { State } from '../../shared/types.ts';
import { Globe, Meteor } from './Globe.tsx';
import { SolarSystem } from './SolarSystem.tsx';
import { Panel } from './Panel.tsx';
import { coverOf, momentAt, starlight, sunlight } from './Sky.tsx';
import { useAlmanac } from './Almanac.tsx';
import { inDays } from './soon.ts';

/** The screen closes by itself, so the one on the wall goes back to the costs. */
export const IDLE = 120_000;
const STEP = 5 * 60_000;

let last: { at: number; heavens: Heavens | null } | undefined;
/** Only when the sky is clear, and never next to bad weather. The sky hardly moves in five minutes. */
export function heavensNow(state: State): Heavens | null {
  const moment = momentAt(state, null);
  if ((starlight(moment) < 0.3 && sunlight(moment).disc < 0.6) || state.outside.some((w) => w.severe)) return null;
  const at = Math.floor(moment.date / STEP) * STEP;
  if (last?.at !== at) last = { at, heavens: heavensAt(at) };
  return last.heavens;
}

/** The sky for whoever asks for it, whatever the weather. */
const skyNow = (state: State): Heavens => skyAbove(Math.floor(momentAt(state, null).date / STEP) * STEP);

/** What it is about, as it really looks. Of two, the nearest is the largest. */
function Picture({ heavens, size }: { heavens: Heavens; size: number }) {
  const [a, b] = heavens.about.map((name) => heavens.lights.find((l) => l.name === name)!), wide = (l: Light) => (l.name === 'Saturnus' ? 0.45 : 1);
  if (!a) return <Meteor size={size} />;
  if (!b) return <Globe light={a} size={size * wide(a)} red={heavens.red} bite={heavens.bite} />;
  return <span className="pair"><Globe light={a} size={size * 0.8 * wide(a)} /><span style={{ right: `${-size * 0.28}rem`, top: `${-size * 0.12}rem` }}><Globe light={b} size={size * 0.34} /></span></span>;
}

/** Always there, so that you can always get to the sky. On a special moment it shows what is going on, in a ring of light. */
export function HeavenSign({ heavens, open }: { heavens: Heavens | null; open: () => void }) {
  const special = heavens && !heavens.ordinary;
  return (
    <button type="button" className={special ? 'planet special' : 'planet'} aria-label={heavens?.name ?? 'Hemel'} onClick={open}>
      {special ? <Picture heavens={heavens} size={1.75} /> : <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM7.2 9.3C3.6 12 1.6 14.7 2.3 16c1 1.7 6.1.3 11.4-2.8S22.7 6.2 21.7 4.5c-.7-1.2-3.7-.8-7.3.9" /></svg>}
    </button>
  );
}

/** What can be seen right now, with the way to the sky itself. */
export function HeavenPanel({ state, close, go, ahead }: { state: State; close: () => void; go: (heavens: Heavens) => void; /** Opens what is coming. */ ahead: () => void }) {
  const now = momentAt(state, null).date, next = useAlmanac(now)?.find((h) => h.big), heavens = skyNow(state), { lights } = heavens, hidden = state.weather && coverOf(state.weather) >= 0.85;
  return (
    <Panel name="Hemel" title="Hemel" close={close}>
      <div><h1>{heavens.title}</h1><p className="gain">{hidden ? 'Er hangen nu wolken voor.' : heavens.text}</p></div>
      <button type="button" className="to-sky" onClick={() => go(heavens)}><Picture heavens={heavens} size={2} />Bekijk de hemel<svg aria-hidden="true" viewBox="0 0 10 16"><path d="M2 2l6 6-6 6" /></svg></button>
      <button type="button" className="to-sky ahead" onClick={ahead}><span>Binnenkort aan de hemel{next && <small>{next.name}, {inDays(next.at, now)}</small>}</span><svg aria-hidden="true" viewBox="0 0 10 16"><path d="M2 2l6 6-6 6" /></svg></button>
      {lights.length > 1 && <ul>{lights.slice(0, 5).map((l) => <li key={l.name}><span className="orb"><Globe light={l} size={l.name === 'Saturnus' ? 0.9 : 1.75} /></span><strong>{l.name}</strong>{Number.isFinite(l.until) && <span>tot {clock(l.until)}</span>}</li>)}</ul>}
    </Panel>
  );
}

/** Seen with your back to the north: east on the left, west on the right. In percent of the width and of the height above the ground. */
const place = ({ azimuth, altitude }: Spot) => ({ x: 50 + ((azimuth - 180) / 145) * 50, y: 78 - altitude * 1.08 });
const DOT: Record<Name, number> = { Zon: 1.75, Maan: 1.5, Venus: 0.7, Jupiter: 0.7, Mars: 0.55, Saturnus: 0.36, Mercurius: 0.4 };

function Chart({ lights, chosen, pick }: { lights: Light[]; chosen: Light | undefined; pick: (name: Name) => void }) {
  const names: { x: number; y: number }[] = [], moon = lights.find((l) => l.name === 'Maan'), m = moon && place(moon);
  return (
    <div className="dome">
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">{chosen && <polyline points={chosen.path.map((p) => { const { x, y } = place(p); return `${x.toFixed(2)},${y.toFixed(2)}`; }).join(' ')} />}</svg>
      <div className="soil">{([['Oost', 90], ['Zuid', 180], ['West', 270]] as const).map(([word, azimuth]) => <span key={word} style={{ left: `${place({ azimuth, altitude: 0 }).x}%` }}>{word}</span>)}</div>
      {[...lights].sort((a, b) => b.altitude - a.altitude).map((l) => {
        const own = place(l), dx = own.x - (m?.x ?? 0), dy = own.y - (m?.y ?? 0), apart = Math.hypot(dx, dy);
        // the moon is drawn much larger than it is, so a planet right next to it stands just beside it
        const beside = m && l !== moon && apart < 9, { x, y } = beside ? m : own, [right, down] = beside ? [(dx / apart) * 1.25, (dy / apart) * 1.25] : [0, 0];
        // names never stand on top of each other
        const above = names.filter((n) => Math.abs(n.x - x) < 30).map((n) => n.y + 9.5), name = Math.max(y + (down / 13.5) * 100, ...above);
        names.push({ x, y: name });
        return <button key={l.name} type="button" className={x > 78 ? 'left' : undefined} aria-pressed={l === chosen} style={{ left: `calc(${x}% + ${right}rem)`, top: `calc(${y}% + ${down}rem)` }} onClick={() => pick(l.name)}><Globe light={l} size={DOT[l.name]} /><span style={{ top: `calc(50% + ${((name - y) / 100) * 13.5 - down}rem)` }}>{l.name}</span></button>;
      })}
    </div>
  );
}

/** What binoculars show, at the right distances. */
function Moons({ date }: { date: number }) {
  const moons = moonsOfJupiter(date);
  return (
    <figure>
      <svg viewBox="-160 -34 320 68" role="img" aria-label={`Jupiter met ${moons.map((m) => m.name).join(', ')}`}>
        <circle r="5.5" fill="#f3dcb8" />
        {moons.map((m, i) => <g key={m.name} transform={`translate(${(m.x * 5.5).toFixed(1)} ${(-m.y * 2.200).toFixed(1)})`}><circle r="1.6" fill="#fff" /><text y={i % 2 ? -9 : 17}>{m.name}</text></g>)}
      </svg>
      <figcaption>Nu door een verrekijker</figcaption>
    </figure>
  );
}

export function howFar(km: number): string {
  const nl = (n: number) => n.toLocaleString('nl-NL', { maximumSignificantDigits: 3 });
  return km < 1e6 ? `${nl(km)} km` : km < 1e10 ? `${nl(km / 1e6)} miljoen km` : `${nl(km / 1e9)} miljard km`;
}
function lightTime(km: number): string {
  const seconds = km / 299_792.458, minutes = Math.round(seconds / 60);
  return seconds < 60 ? `${seconds.toFixed(1).replace('.', ',')} seconden` : minutes < 60 ? `${minutes} ${minutes === 1 ? 'minuut' : 'minuten'}` : `${Math.floor(minutes / 60)} uur en ${minutes % 60} min`;
}

function HeavenScreen({ heavens, date, close }: { heavens: Heavens; date: number; close: () => void }) {
  const { lights, about } = heavens, first = about.at(-1) ?? null;
  const [picked, pick] = useState<Name | null>(first);
  // what has set in the meantime cannot stay chosen
  const chosen = lights.find((l) => l.name === picked), main = !chosen || picked === first;
  useEffect(() => { const timer = setTimeout(close, IDLE); return () => clearTimeout(timer); }, [close, picked]);
  const facts = chosen && [
    ['Hoogste punt', clock(chosen.highest)], ...(Number.isFinite(chosen.until) ? [[chosen.name === 'Zon' ? 'Gaat onder' : 'Te zien tot', clock(chosen.until)]] : []), ['Helderheid', `${chosen.magnitude.toFixed(1).replace('.', ',').replace('-', '−')} mag`],
    ['Afstand', howFar(chosen.distance)], ['Licht onderweg', lightTime(chosen.distance)], ...(chosen.constellation ? [['Sterrenbeeld', chosen.constellation]] : [])
  ];
  return (
    <section className="gaze">
      <button type="button" className="back" onClick={close}><svg aria-hidden="true" viewBox="0 0 10 16"><path d="M8 2L2 8l6 6" /></svg>Terug</button>
      <div className="portrait">
        {main ? <Picture heavens={heavens} size={chosen?.name === 'Jupiter' && about.length < 2 ? 9.5 : 12} /> : <Globe light={chosen} size={chosen.name === 'Saturnus' ? 7 : chosen.name === 'Jupiter' ? 9.5 : 12} />}
        {chosen?.name === 'Jupiter' && <Moons date={date} />}
      </div>
      <div className="told" aria-live="polite">
        <h1>{main ? heavens.title : chosen.title}</h1>
        <p>{main ? heavens.text : chosen.text}</p>
        {facts && <dl>{facts.map(([what, value]) => <div key={what}><dt>{what}</dt><dd>{value}</dd></div>)}</dl>}
      </div>
      <Chart lights={lights} chosen={chosen} pick={pick} />
      <p className="credit">Beelden: Solar System Scope, CC BY 4.0</p>
    </section>
  );
}

/** Whether it opens on the flat screen, instead of over the landscape on the Nu screen. */
export const isFlat = (heavens: Heavens) => !heavens.about.length || !!heavens.red || !!heavens.bite;

/** What opens after a tap: the sky above you, and from there a flight to it. Shooting stars and eclipses are not to be seen from there, and neither is anything on a screen without 3D. */
export function Gaze({ heavens, date, flat, failed, close }: { heavens: Heavens; date: number; flat: boolean; failed: () => void; close: () => void }) {
  return flat ? <HeavenScreen heavens={heavens} date={date} close={close} /> : <SolarSystem heavens={heavens} date={date} close={close} failed={failed} />;
}
