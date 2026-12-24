import { useEffect, useRef, useState } from 'react';
import type { Heavens, Name } from '../../shared/heavens.ts';
import { clock } from '../../shared/format.ts';
import { howFar, IDLE } from './Heavens.tsx';
import { BODIES, SHIP, type Id, type Spot } from './space/bodies.ts';
import type { Space } from './space/space.ts';

const idOf = (name: Name) => BODIES.find((b) => b.name === name)!.id;

/** The whole solar system as it stands now, with the planet that was in the picture on the Nu screen up front. */
export function SolarSystem({ heavens, date, close, failed }: { heavens: Heavens; date: number; close: () => void; failed: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), names = useRef<HTMLDivElement>(null), row = useRef<HTMLElement>(null), space = useRef<Space>(null), taps = useRef<number[]>([]);
  const [first] = useState(() => ({ id: idOf(heavens.about.at(-1)!), date }));
  const [focus, setFocus] = useState<Spot | null>(first.id), [near, setNear] = useState(false), [part, setPart] = useState(0), [pictures, setPictures] = useState<Record<Id, string> | null>(null), [distances, setDistances] = useState<Record<Id, number> | null>(null);

  useEffect(() => {
    const stopped = new AbortController();
    void (async () => {
      try {
        // all of this is only fetched after a tap
        const { openSpace, distancesAt } = await import('./space/space.ts');
        stopped.signal.throwIfAborted();
        setDistances(distancesAt(first.date));
        const opened = await openSpace({ canvas: canvas.current!, names: names.current!, date: first.date, start: first.id, progress: setPart, ready: setPictures, focus: setFocus, close: setNear }, stopped.signal);
        if (stopped.signal.aborted) opened.stop(); else space.current = opened;
      } catch (error) {
        if (stopped.signal.aborted) return;
        console.error(error);
        failed();
      }
    })();
    return () => { stopped.abort(); space.current?.stop(); space.current = null; };
  }, [first, failed]);

  // the one on the wall goes back to the costs when nobody touches it
  useEffect(() => {
    let timer = setTimeout(close, IDLE);
    const again = () => { clearTimeout(timer); timer = setTimeout(close, IDLE); }, key = (e: KeyboardEvent) => { again(); if (e.key === 'Escape') close(); };
    addEventListener('pointerdown', again);
    addEventListener('pointermove', again);
    addEventListener('wheel', again);
    addEventListener('keydown', key);
    return () => { clearTimeout(timer); removeEventListener('pointerdown', again); removeEventListener('pointermove', again); removeEventListener('wheel', again); removeEventListener('keydown', key); };
  }, [close]);

  useEffect(() => { row.current?.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }, [focus, pictures]);

  const body = focus === 'Ship' ? SHIP : BODIES.find((b) => b.id === focus), light = heavens.lights.find((l) => l.name === body?.name), ready = !!pictures;
  const text = body && (body.id === first.id ? `${heavens.title} ${heavens.text}` : light ? `${light.title} ${body.text}` : body.text);
  const facts = body && [...(light && Number.isFinite(light.until) ? [...body.facts.slice(0, 2), [light.name === 'Zon' ? 'Gaat onder' : 'Te zien tot', clock(light.until)]] : body.facts), ...(distances && body.id !== 'Ship' ? [[body.id === 'Earth' ? 'Nu tot de zon' : 'Nu van ons vandaan', howFar(distances[body.id])]] : [])];
  /** Three quick taps on the title. */
  const knock = ({ timeStamp: now }: { timeStamp: number }) => { taps.current = [...taps.current.filter((t) => now - t < 1200), now]; if (taps.current.length > 2) { taps.current = []; space.current?.salute(); } };

  return (
    <section className="space" aria-label="Zonnestelsel" data-on={focus ?? undefined}>
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={names} className="names" aria-hidden="true" />
      {focus ? <button type="button" className="back" disabled={!ready} onClick={() => space.current?.fly(null)}><svg aria-hidden="true" viewBox="0 0 10 16"><path d="M8 2L2 8l6 6" /></svg>Zonnestelsel</button>
        : <header onClick={knock}><h1>Zonnestelsel van nu</h1><p>{new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' }).format(first.date)}</p></header>}
      <button type="button" className="shut" aria-label="Sluiten" onClick={close}><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 2l12 12M14 2L2 14" /></svg></button>
      {ready && body && <div className={near ? 'about near' : 'about'} key={body.id} aria-live="polite"><h1>{body.name}</h1><div className="more"><div><p>{text}</p><dl>{facts!.map(([what, value]) => <div key={what}><dt>{what}</dt><dd>{value}</dd></div>)}</dl></div></div></div>}
      {ready && !focus && <p className="credit">Plekken zijn echt, afstanden en maten zijn aangepast. Kaarten: NASA, USGS, Solar System Scope (CC BY 4.0) en Ruslan Kabatsayev (maan, CC BY-SA 4.0). Sterren: d3-celestial.</p>}
      <nav ref={row} aria-label="Kies een hemellichaam">{pictures && BODIES.map((b) => <button key={b.id} type="button" aria-current={b.id === focus ? 'true' : undefined} onClick={() => { if (b.id !== focus) space.current?.fly(b.id); }}><img src={pictures[b.id]} alt="" draggable={false} />{b.name}</button>)}</nav>
      <p className={ready ? 'loading done' : 'loading'} role="status">{!ready && 'De planeten komen eraan'}<i style={{ transform: `scaleX(${part})` }} /></p>
    </section>
  );
}
