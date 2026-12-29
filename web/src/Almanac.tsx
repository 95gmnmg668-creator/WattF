import { useCallback, useEffect, useRef, useState } from 'react';
import { almanac, biteAt, examples, RARITIES, type Happening } from '../../shared/almanac.ts';
import { capital } from '../../shared/format.ts';
import { HOUR, localDate } from '../../shared/time.ts';
import { lookOf } from './fromHere.ts';
import { Globe, Meteor } from './Globe.tsx';
import { Story } from './Story.tsx';

const DAY = 24 * HOUR, IDLE = 120_000, zone = 'Europe/Amsterdam';
const format = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat('nl-NL', { ...o, timeZone: zone }); return (ms: number) => f.format(ms); };
const monthOf = format({ month: 'long', year: 'numeric' }), number = format({ day: 'numeric' }), weekday = format({ weekday: 'short' }), dayOf = format({ weekday: 'long', day: 'numeric', month: 'long' }), fullDay = format({ day: 'numeric', month: 'long', year: 'numeric' });

let kept: { day: string; list: Happening[] } | undefined;
/** The coming year. It takes a moment to work out, so only when someone asks for it, once a day, and after the screen has been drawn. */
export function useAlmanac(now: number): Happening[] | null {
  const day = localDate(now), [, drawn] = useState('');
  useEffect(() => {
    if (kept?.day === day) return;
    const timer = setTimeout(() => { kept = { day, list: almanac(now - 6 * HOUR, now + 366 * DAY) }; drawn(day); }, 60);
    return () => clearTimeout(timer);
  }, [day, now]);
  return kept?.day === day ? kept.list.filter((h) => h.at > now - 3 * HOUR) : null;
}
/** On which day and at what time to look. */
const whenOf = (h: Happening, now: number) => `${capital(h.at - now > 300 * DAY ? fullDay(h.at) : dayOf(h.at))}, ${h.when}`;

export function Portrait({ of: h, size }: { of: Happening; size: number }) {
  const [a, b] = h.about, wide = (n: string) => (n === 'Saturnus' ? 0.45 : 1);
  if (!a) return <Meteor size={size} />;
  if (h.kind === 'lunar') return <Globe light={{ name: 'Maan', lit: 1, right: true, tilt: 0 }} red={h.covered === 1} size={size} />;
  if (a === 'Zon') return <Globe light={{ name: 'Zon', lit: 1, right: true, tilt: 0 }} size={size} {...(h.kind === 'solar' && { bite: biteAt(h.at) })} />;
  if (!b) return <Globe light={lookOf(a, h.at)} size={size * wide(a)} />;
  return <span className="pair"><Globe light={lookOf(a, h.at)} size={size * 0.8 * wide(a)} /><span style={{ right: `${-size * 0.24}rem`, top: `${-size * 0.1}rem` }}><Globe light={lookOf(b, h.at)} size={size * 0.36 * wide(b)} /></span></span>;
}

const TABS = [['soon', 'Binnenkort'], ['kinds', 'Voorbeelden'], ['rare', 'Zeldzaam']] as const;

/** What is coming in the sky, with an explanation in the solar system behind each of them. */
export function Almanac({ now, close }: { now: number; close: () => void }) {
  const list = useAlmanac(now), [tab, setTab] = useState<(typeof TABS)[number][0]>('soon'), [open, setOpen] = useState<Happening | null>(null), [kinds, setKinds] = useState<Happening[] | null>(null), section = useRef<HTMLElement>(null), scrolled = useRef(0);
  useEffect(() => {
    if (tab !== 'kinds' || kinds || !list) return;
    const timer = setTimeout(() => setKinds(examples(now, list)), 60);
    return () => clearTimeout(timer);
  }, [tab, kinds, list, now]);
  useEffect(() => {
    const others = [...section.current!.parentElement!.children].filter((e) => e !== section.current);
    for (const e of others) e.toggleAttribute('inert', true);
    return () => { for (const e of others) e.toggleAttribute('inert', false); };
  }, []);
  const back = useCallback(() => setOpen(null), []);
  // the one on the wall goes back to the costs when nobody touches it
  useEffect(() => {
    let timer = setTimeout(close, IDLE);
    const again = () => { clearTimeout(timer); timer = setTimeout(close, IDLE); }, key = (e: KeyboardEvent) => { again(); if (e.key === 'Escape') { if (open) back(); else close(); } }, on = ['pointerdown', 'pointermove', 'wheel', 'scroll'] as const;
    for (const what of on) addEventListener(what, again, true);
    addEventListener('keydown', key);
    return () => { clearTimeout(timer); for (const what of on) removeEventListener(what, again, true); removeEventListener('keydown', key); };
  }, [close, open, back]);

  const months = (list ?? []).reduce<{ name: string; items: Happening[] }[]>((all, h) => { const name = monthOf(h.at), last = all.at(-1); if (last?.name === name) last.items.push(h); else all.push({ name, items: [h] }); return all; }, []);
  const waiting = <p className="wait" role="status">Even rekenen</p>;
  return (
    <section ref={section} className="almanac" aria-label="Binnenkort aan de hemel">
      <div className="pages" inert={!!open} ref={(e) => { if (e && !open) e.scrollTop = scrolled.current; }} onScroll={(e) => { scrolled.current = e.currentTarget.scrollTop; }}>
        <header>
          <h1>Aan de hemel</h1>
          <button type="button" className="close" aria-label="Sluiten" onClick={close}><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 2l12 12M14 2L2 14" /></svg></button>
          <div className="tabs" role="tablist">{TABS.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { scrolled.current = 0; setTab(id); }}>{name}</button>)}</div>
        </header>
        {tab === 'soon' ? !list ? waiting : months.map((m) => (
          <section key={m.name}>
            <h2>{capital(m.name)}</h2>
            <ul>{m.items.map((h) => (
              <li key={h.id}><button type="button" className={h.big ? 'big' : undefined} onClick={() => setOpen(h)}>
                <time dateTime={localDate(h.at)}><strong>{number(h.at)}</strong>{weekday(h.at)}</time>
                <span className="orb"><Portrait of={h} size={h.big ? 2.5 : 1.75} /></span>
                <span className="what"><strong>{h.name}</strong><span>{capital(h.when)}</span>{h.big && <span>{h.text}</span>}</span>
              </button></li>
            ))}</ul>
          </section>
        )) : tab === 'kinds' ? !kinds ? waiting : (
          <ul className="kinds">{kinds.map((h) => (
            <li key={h.id}><button type="button" onClick={() => setOpen(h)}><span className="orb"><Portrait of={h} size={3.5} /></span><strong>{h.name}</strong><span>{fullDay(h.at)}</span></button></li>
          ))}</ul>
        ) : (
          <ul className="rare">{RARITIES.filter((r) => !r.until || r.until > now).map((r) => (
            <li key={r.name}><h2>{r.name}</h2><p className="date">{capital(r.date)}</p><p>{r.text}</p><a href={r.link} target="_blank" rel="noreferrer">Uitleg bij {r.at}</a></li>
          ))}</ul>
        )}
        {tab !== 'rare' && <p className="credit">Berekend voor het midden van Nederland. Wolken tellen niet mee. Beelden: Solar System Scope, CC BY 4.0. Vallende sterren: IMO.</p>}
      </div>
      {open && <Story key={open.id} happening={open} when={whenOf(open, now)} back={back} close={close} />}
    </section>
  );
}
