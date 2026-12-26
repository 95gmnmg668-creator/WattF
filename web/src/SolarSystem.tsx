import { useCallback, useEffect, useRef, useState } from 'react';
import type { Heavens, Name } from '../../shared/heavens.ts';
import type { Pass, Station } from '../../shared/station.ts';
import { capital, clock } from '../../shared/format.ts';
import { howFar, IDLE } from './Heavens.tsx';
import { BODIES, faceOf, type Id, type Spot } from './space/bodies.ts';
import { Card, type Told } from './space/Card.tsx';
import { SIGNS } from './space/constellations.ts';
import type { Live } from './space/artemis.ts';
import { station } from './source.ts';
import { CRAFT, craftOf, portraitOf } from './space/craft.ts';
import { FAR, smallOf } from './space/far.ts';
import type { Space } from './space/space.ts';

/** What the astronauts are doing on that part of the way. */
/** How long the Nu screen takes to come through, in ms. */
const FADES = 650;
const PHASES: Record<Live['phase'], string> = {
  round: 'Eerst een dag rond de aarde, om alles te testen.',
  out: 'De motor heeft gebrand. Nu vier dagen naar de maan.',
  behind: 'Achter de maan langs. Zo ver van huis was nog nooit iemand.',
  back: 'De maan heeft ze teruggezwaaid. Nu vanzelf naar huis.',
  home: 'De dampkring in, en dan een plons in de Stille Oceaan.'
};
const about = (n: number) => (Math.round(n / (n < 20_000 ? 100 : 1000)) * (n < 20_000 ? 100 : 1000)).toLocaleString('nl-NL');
const idOf = (name: Name) => BODIES.find((b) => b.name === name)!.id;

/** First the sky as it is above you now, with what was in the picture on the Nu screen in the middle. From there you fly to it, and into the whole solar system. */
export function SolarSystem({ heavens, date, close, failed }: { heavens: Heavens; date: number; close: () => void; failed: () => void }) {
  const section = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), names = useRef<HTMLDivElement>(null), row = useRef<HTMLElement>(null), space = useRef<Space>(null);
  const [first] = useState(() => ({ about: heavens.about.map(idOf), lined: heavens.about.length > 1 || !!heavens.full, date }));
  const [focus, setFocus] = useState<Spot | null>('Sky'), [picked, setPicked] = useState<string | null>(null), [going, setGoing] = useState(false), [landed, setLanded] = useState(false), [old, setOld] = useState<Told | null>(null), [rises, setRises] = useState<Record<string, number | null>>({}), [far, setFar] = useState(false), [near, setNear] = useState(false), [part, setPart] = useState(0), [ready, setReady] = useState(false), [distances, setDistances] = useState<Record<Id, number> | null>(null), [probes, setProbes] = useState<Record<string, number>>({}), [fleet, setFleet] = useState(false), [orbit, setOrbit] = useState<{ known: Station; passes: Pass[]; say: Pick<typeof import('../../shared/station.ts'), 'dayOf' | 'tellPass'> } | null>(null), [moment, setMoment] = useState(date), [live, setLive] = useState<Live | null>(null), [down, setDown] = useState(false), [kept, setKept] = useState(false), [round, setRound] = useState(0);
  /** Close by, the card makes room for the surface by itself, unless you pull it up again. */
  const low = near ? !kept : down, tuck = (on: boolean) => { if (near) setKept(!on); else setDown(on); };

  /** Back to the costs: your eyes go down to the house, and the clock comes back around it. */
  const shut = useCallback(() => {
    if (section.current?.classList.contains('going')) return;
    setGoing(true);
    // only once the house stands still the Nu screen comes through, otherwise you see it twice
    let there = false;
    const arrived = () => {
      if (there) return;
      there = true;
      setLanded(true);
      setTimeout(close, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FADES);
    };
    if (!space.current) return arrived();
    space.current.home(arrived);
    // also when the drawing stands still
    setTimeout(arrived, 8000);
  }, [close]);

  useEffect(() => {
    // the screen underneath rests meanwhile
    const others = [...section.current!.parentElement!.children].filter((e) => e !== section.current);
    for (const e of others) e.toggleAttribute('inert', true);
    return () => { for (const e of others) e.toggleAttribute('inert', false); };
  }, []);

  useEffect(() => {
    const drawing = () => section.current?.parentElement?.querySelector('.dial .scene:not(.heaven)');
    const stopped = new AbortController();
    // the system can take the graphics chip away, for instance when a tablet runs short of memory: once more from the start, and otherwise the flat screen
    const lost = () => {
      if (stopped.signal.aborted) return;
      if (round) return failed();
      setReady(false); setFocus('Sky'); setLive(null); setPicked(null); setOld(null); setNear(false); setKept(false); setFar(false); setFleet(false); setPart(0);
      setRound(1);
    };
    void (async () => {
      try {
        // all of this is only fetched after a tap
        const [{ openSpace, distancesAt }, { risesAt }, { voyagerAt }] = await Promise.all([import('./space/space.ts'), import('./space/overhead.ts'), import('./space/voyager.ts')]);
        stopped.signal.throwIfAborted();
        setDistances(distancesAt(first.date));
        setProbes({ Voyager1: voyagerAt('Voyager1', first.date), Voyager2: voyagerAt('Voyager2', first.date) });
        setRises(risesAt(first.date));
        const opened = await openSpace({ canvas: canvas.current!, names: names.current!, date: first.date, land: { drawing: drawing(), drawn: () => drawing()?.getBoundingClientRect() }, about: first.about, lined: first.lined, lost, chosen: setPicked, live: setLive, progress: setPart, ready: () => setReady(true), focus: (id) => { setFocus(id); if (id === 'Sky') setFleet(false); }, close: (on) => { setNear(on); setKept(false); } }, stopped.signal);
        if (stopped.signal.aborted) { opened.stop(); return; }
        space.current = opened;
        // this one comes from outside, so nothing waits for it
        const [known, say] = await Promise.all([station().catch(() => null), import('../../shared/station.ts')]);
        if (stopped.signal.aborted || !known || !say.usable(known.orbit, first.date)) return;
        opened.follow(known.orbit, known.place);
        setOrbit({ known, say, passes: say.followed(known.orbit).passes(known.place, first.date) });
      } catch (error) {
        if (stopped.signal.aborted) return;
        console.error(error);
        failed();
      }
    })();
    return () => { stopped.abort(); space.current?.stop(); space.current = null; };
  }, [first, failed, round]);

  // it moves on while you look
  useEffect(() => {
    const since = performance.now(), timer = setInterval(() => setMoment(first.date + performance.now() - since), 10_000);
    return () => clearInterval(timer);
  }, [first]);

  // the one on the wall goes back to the costs when nobody touches it
  useEffect(() => {
    let timer = setTimeout(shut, IDLE);
    const again = () => { clearTimeout(timer); timer = setTimeout(shut, IDLE); }, key = (e: KeyboardEvent) => { again(); if (e.key === 'Escape') shut(); };
    addEventListener('pointerdown', again);
    addEventListener('pointermove', again);
    addEventListener('wheel', again);
    addEventListener('keydown', key);
    return () => { clearTimeout(timer); removeEventListener('pointerdown', again); removeEventListener('pointermove', again); removeEventListener('wheel', again); removeEventListener('keydown', key); };
  }, [shut]);

  useEffect(() => {
    const now = row.current?.querySelector('[aria-current]');
    if (now) now.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); else if (far || fleet) row.current?.scrollTo({ left: 0 });
  }, [focus, picked, ready, far, fleet]);

  useEffect(() => { space.current?.tuck(low); }, [low, ready]);

  const sky = focus === 'Sky', line = focus === 'Line', subject = (id: string | undefined) => !!id && first.about.includes(id as Id);
  const base = craftOf(focus === 'Sky' ? picked : focus), coming = orbit?.passes.filter((p) => p.end > moment) ?? [];
  /** Where the space station really is now, and when you can see it yourself. */
  const craft = base?.id === 'ISS' && orbit ? {
    ...base, text: coming[0] ? `${orbit.say.tellPass(coming[0], moment)} Alleen als het helder is.` : 'De komende dagen komt hij bij jou niet zichtbaar over.',
    facts: [...(coming[1] ? [['Daarna', capital(orbit.say.dayOf(coming[1].start, moment))] as [string, string]] : []), ...base.facts.filter(([what]) => what !== 'Lengte')],
    note: `${orbit.known.example ? 'Een voorbeeldbaan: plek en tijden zijn hier niet echt. In WattF zelf komt de baan van CelesTrak.' : 'De plek en de tijden zijn van nu, de kijkrichting is gekozen.'} Het model is veel te groot getekend. ${orbit.known.example ? '' : 'Baan: CelesTrak. '}Model: NASA, aangepast.`
  } : base, away = craft && probes[craft.id], body = craft ? undefined : BODIES.find((b) => b.id === (sky ? picked : focus)), sign = sky ? SIGNS.find((s) => s.id === picked) : undefined, light = heavens.lights.find((l) => l.name === body?.name);
  const text = body && (subject(body.id) ? `${heavens.title} ${heavens.text}` : light ? `${light.title} ${body.text}` : body.text);
  const facts = body && [...(light && Number.isFinite(light.until) ? [...body.facts.slice(0, 2), [light.name === 'Zon' ? 'Gaat onder' : 'Te zien tot', clock(light.until)]] : body.facts), ...(distances ? [[body.id === 'Earth' ? 'Nu tot de zon' : 'Nu van ons vandaan', howFar(distances[body.id])]] : [])];
  const deep = sky ? FAR.find((d) => d.id === picked) : undefined;
  /** For what is below the horizon now. */
  const later = (id: string) => (!(id in rises) ? null : rises[id] == null ? id === 'carina' ? 'In Nederland komt hij nooit boven de horizon.' : 'Hij komt vandaag niet boven de horizon.' : `Staat nu onder de horizon en komt op om ${clock(rises[id])}.`);
  /** What the words beside the picture say. */
  const told = craft && live ? { name: craft.name, text: PHASES[live.phase], facts: [['Dag', `${live.day} van 10`], ['Snelheid', `${about(live.speed)} km per uur`], ['Boven de aarde', `${about(live.earth)} km`], ['Boven de maan', `${about(live.moon)} km`]], note: 'Een terugblik op april 2026. Baan: NASA.' } : craft ? { name: craft.name, text: craft.text, facts: [...craft.facts, ...(away ? [['Nu van ons vandaan', howFar(away)], ['Bericht onderweg', `Ongeveer ${Math.round(away / 299_792.458 / 3600)} uur`]] : [])], note: craft.note } : deep ? { name: deep.name, text: later(deep.id) ? `${deep.text} ${later(deep.id)}` : deep.text, facts: deep.facts, note: `${deep.id === 'carina' ? '' : 'Foto met lange belichting, je oog ziet er minder kleur in. '}Beeld: ${deep.credit}.` } : sign ? { name: sign.name, text: sign.text, facts: [] }
    : line ? { name: heavens.about.length > 1 ? 'Samenstand' : heavens.name, text: heavens.about.length > 1 ? heavens.text : 'De zon staat aan de andere kant van de aarde en schijnt vol op de kant die wij zien. Meestal schuift de maan net boven of onder de schaduw van de aarde langs.', facts: distances ? heavens.about.map((name) => [name, howFar(distances[idOf(name)])]) : [] }
    : body && { name: sky && subject(body.id) && heavens.about.length > 1 ? heavens.about.join(' en ') : body.name, text: sky && subject(body.id) ? `${heavens.title} ${heavens.text}` : sky ? light?.title ?? later(body.id) ?? (body.id === 'Uranus' || body.id === 'Neptune' ? 'Staat nu boven de horizon, maar is te zwak voor het blote oog.' : body.text) : text!, facts: sky ? [] : facts! };
  const words: Told | null = told ? { ...told, facts: told.facts as [string, string][], note: 'note' in told ? told.note : line ? 'Richtingen zijn echt, afstanden en maten zijn aangepast.' : undefined, credit: deep?.credit, quiet: !!live, kind: deep ? 'aloft deep' : sky ? 'aloft' : line ? 'lined' : '' } : null, shown = words ? `${focus}${words.name}` : '';
  // what has been said fades away instead of being gone at once
  const last = useRef<Told | null>(null);
  useEffect(() => {
    last.current = words;
  });
  useEffect(() => {
    if (!shown) return;
    return () => { setOld(last.current); };
  }, [shown]);
  /** Under a name in the sky: whether it is up, and otherwise when it comes. */
  const when = (id: string) => sky && <em>{id === 'Earth' ? 'hier' : !(id in rises) ? 'nu' : rises[id] == null ? 'vandaag niet' : `op ${clock(rises[id])}`}</em>;
  const ships = !(sky && far) && (fleet || (!!craft && !sky));
  const go = () => { if (craft) return space.current?.fly(craft.id); if (body) space.current?.fly(first.lined && subject(body.id) ? 'Line' : body.id); };
  const at = <p>{new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' }).format(first.date)}</p>;

  return (
    <section ref={section} className={`space${ready ? ' ready' : ''}${going ? ' going' : ''}${landed ? ' landed' : ''}`} aria-label="Zonnestelsel" data-on={focus ?? undefined}>
      <canvas key={round} ref={canvas} aria-hidden="true" />
      <div ref={names} className="names" aria-hidden="true" />
      {sky ? <header><h1>Boven je hoofd</h1>{at}</header>
        : focus ? <button type="button" className="back" disabled={!ready} onClick={() => space.current?.fly(line ? 'Sky' : null)}><svg aria-hidden="true" viewBox="0 0 10 16"><path d="M8 2L2 8l6 6" /></svg>{line ? 'Hemel' : 'Zonnestelsel'}</button>
        : <header><h1>Zonnestelsel van nu</h1>{at}</header>}
      {ready && (sky || !focus || line) && <button type="button" className="across" onClick={() => space.current?.fly(sky || line ? null : 'Sky')}>{sky || line ? 'Zonnestelsel' : 'Hemel'}</button>}
      <button type="button" className="shut" aria-label="Sluiten" onClick={shut}><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 2l12 12M14 2L2 14" /></svg></button>
      {ready && (words ?? old) && <Card words={(words ?? old)!} gone={!words} low={low} tuck={tuck}>{sky && (body || craft) && <button type="button" className="go" onClick={go}>{first.lined && subject(body?.id) ? 'Bekijk vanuit de ruimte' : 'Vlieg erheen'}<svg aria-hidden="true" viewBox="0 0 10 16"><path d="M2 2l6 6-6 6" /></svg></button>}{craft?.id === 'Artemis' && <button type="button" className="go" onClick={() => space.current?.ride()}>{live ? 'Stop de vlucht' : 'Vlieg het rondje mee'}{!live && <svg aria-hidden="true" viewBox="0 0 10 16"><path d="M2 2l6 6-6 6" /></svg>}</button>}{away && <button type="button" className="go" onClick={() => space.current?.back()}>Kijk terug naar huis<svg aria-hidden="true" viewBox="0 0 10 16"><path d="M2 2l6 6-6 6" /></svg></button>}</Card>}

      {ready && !focus && <p className="credit">Plekken zijn echt, afstanden en maten zijn aangepast. Kaarten: NASA, USGS, Solar System Scope (CC BY 4.0) en Ruslan Kabatsayev (maan, CC BY-SA 4.0). Sterren: d3-celestial.</p>}
      <nav ref={row} className={sky && !ships ? 'timed' : undefined} aria-label={sky && far ? 'Ver weg' : ships ? 'Ruimtevaart' : 'Kies een hemellichaam'}>{ready && !line && (sky && far ? <>
        <button type="button" className="fold" onClick={() => setFar(false)}><svg aria-hidden="true" viewBox="0 0 10 16"><path d="M8 2L2 8l6 6" /></svg>Planeten</button>
        {FAR.map((d, i) => <button key={d.id} type="button" className={d.id in rises ? 'under' : undefined} aria-label={d.name} title={later(d.id) ?? undefined} style={{ animationDelay: `${i * 0.035}s` }} aria-current={d.id === picked ? 'true' : undefined} onClick={() => space.current?.choose(d.id)}><img src={smallOf(d.id)} alt="" draggable={false} />{d.short}{when(d.id)}</button>)}
      </> : ships ? <>
        <button type="button" className="fold" onClick={() => { setFleet(false); if (craft) space.current?.fly(craft.at ?? null); }}><svg aria-hidden="true" viewBox="0 0 10 16"><path d="M8 2L2 8l6 6" /></svg>Planeten</button>
        {CRAFT.map((c, i) => <button key={c.id} type="button" aria-label={c.name} style={{ animationDelay: `${i * 0.035}s` }} aria-current={c === craft ? 'true' : undefined} onClick={() => { setFleet(true); if (c !== craft) space.current?.fly(c.id); }}><img src={portraitOf(c)} alt="" draggable={false} />{c.short}</button>)}
      </> : <>
        {BODIES.map((b) => <button key={b.id} type="button" className={sky && b.id in rises ? 'under' : undefined} aria-current={b.id === (sky ? picked : focus) ? 'true' : undefined} onClick={() => { if (sky && b.id !== 'Earth') space.current?.choose(b.id); else if (b.id !== focus) space.current?.fly(b.id); }}><img src={faceOf(b.id)} alt="" draggable={false} />{b.name}{when(b.id)}</button>)}
        <span className="ends">
        {sky && <button type="button" className="stack" aria-expanded={false} onClick={() => setFar(true)}><span aria-hidden="true">{['andromeda', 'helix', 'orion'].map((id) => <img key={id} src={smallOf(id)} alt="" draggable={false} />)}</span>Ver weg</button>}
        <button type="button" className="stack" aria-expanded={false} onClick={() => setFleet(true)}><span aria-hidden="true">{['Cassini', 'Webb', 'Voyager1'].map((id) => <img key={id} src={portraitOf(craftOf(id)!)} alt="" draggable={false} />)}</span>Ruimtevaart</button>
        </span>
      </>)}</nav>
      <p className={ready ? 'loading done' : 'loading'} role="status">{!ready && <span>De planeten komen eraan</span>}<i style={{ transform: `scaleX(${part})` }} /></p>
    </section>
  );
}
