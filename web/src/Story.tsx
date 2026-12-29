import { useEffect, useRef, useState } from 'react';
import type { Happening } from '../../shared/almanac.ts';
import { captionOf, windowOn } from './fromHere.ts';
import { Card } from './space/Card.tsx';
import type { Story as Drawing } from './space/story.ts';
import { whyOf } from './stories.ts';

/** How long it takes from the start to the end, in ms. */
const LASTS = 16_000;
const zone = 'Europe/Amsterdam', stamp = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: zone }), day = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });
const slowly = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One of them, explained in the solar system: it runs by itself once, and then you can move it through time with your finger. */
export function Story({ happening, when, back, close }: { happening: Happening; /** The day and the hours to look, in words. */ when: string; back: () => void; close: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), names = useRef<HTMLDivElement>(null), small = useRef<HTMLCanvasElement>(null), drawing = useRef<Drawing>(null), slider = useRef<HTMLInputElement>(null), said = useRef<HTMLOutputElement>(null);
  const [ready, setReady] = useState(false), [flat, setFlat] = useState(false), [low, setLow] = useState(false), [playing, setPlaying] = useState(false), [span, setSpan] = useState(1);
  /** From -1, long before it, to 1. */
  const at = useRef(slowly() ? 0 : -1);
  const why = whyOf(happening), { peak } = happening, short = span < 2 * 86_400_000;

  useEffect(() => {
    const stopped = new AbortController();
    void (async () => {
      try {
        const { openStory, spanOf } = await import('./space/story.ts');
        stopped.signal.throwIfAborted();
        setSpan(spanOf(happening));
        const opened = await openStory({ canvas: canvas.current!, names: names.current!, happening, lost: () => { if (!stopped.signal.aborted) setFlat(true); } }, stopped.signal);
        if (stopped.signal.aborted) return opened.stop();
        drawing.current = opened;
        setReady(true);
        setPlaying(!slowly());
      } catch (error) {
        if (stopped.signal.aborted) return;
        // without 3D the words and the small window are still there
        console.error(error);
        setFlat(true);
        setPlaying(!slowly());
      }
    })();
    return () => { stopped.abort(); drawing.current?.stop(); drawing.current = null; };
  }, [happening]);

  // both pictures and the slider follow the same moment
  useEffect(() => {
    if (!ready && !flat) return;
    let frame = 0, last = performance.now(), drawn = NaN, stopped = false, look: Awaited<ReturnType<typeof windowOn>> | null = null;
    const c = small.current!.getContext('2d')!, moving = happening.kind === 'shower' && !slowly();
    void windowOn(c, happening).then((made) => { if (!stopped) { look = made; drawn = NaN; } }).catch(console.error);
    const tell = () => {
      const ms = peak + at.current * span;
      drawing.current?.show(ms);
      if (slider.current) slider.current.value = String(at.current);
      if (said.current) said.current.textContent = (short ? stamp : day).format(ms);
      return ms;
    };
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      const dt = Math.min(100, now - last);
      last = now;
      if (playing) {
        // slower around the moment itself, because that is what it is about
        at.current += (dt / LASTS) * 2 * (0.45 + 1.1 * Math.min(1, Math.abs(at.current) * 2.2));
        if (at.current >= 1) { at.current = 1; setPlaying(false); }
      }
      if (at.current === drawn && !(moving && look)) return;
      const ms = tell();
      if (!look) return;
      const dots = Math.round(small.current!.clientWidth * Math.min(2, devicePixelRatio));
      if (dots && small.current!.width !== dots) small.current!.width = small.current!.height = dots;
      look(ms, dots, now / 1000);
      drawn = at.current;
    };
    frame = requestAnimationFrame(step);
    return () => { stopped = true; cancelAnimationFrame(frame); };
  }, [ready, flat, playing, happening, peak, span, short]);

  return (
    <section className={`space story${ready ? ' ready' : ''}${flat ? ' flat' : ''}`} aria-label={happening.name}>
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={names} className="names" aria-hidden="true" />
      <button type="button" className="back" onClick={back}><svg aria-hidden="true" viewBox="0 0 10 16"><path d="M8 2L2 8l6 6" /></svg>Kalender</button>
      <button type="button" className="shut" aria-label="Sluiten" onClick={close}><svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 2l12 12M14 2L2 14" /></svg></button>
      <figure className="window"><canvas ref={small} role="img" aria-label={captionOf(happening)} /><figcaption>{captionOf(happening)}</figcaption></figure>
      <Card words={{ name: happening.name, text: why.text, facts: [['Kijken', when]], note: `${why.note} Kaarten: NASA, Solar System Scope (CC BY 4.0), Ruslan Kabatsayev (maan, CC BY-SA 4.0).`, kind: '' }} gone={false} low={low} tuck={setLow} />
      <div className="time">
        <button type="button" aria-label={playing ? 'Stop' : 'Speel af'} onClick={() => { if (!playing && at.current >= 1) at.current = -1; setPlaying(!playing); }}><svg aria-hidden="true" viewBox="0 0 24 24">{playing ? <path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" /> : <path d="M8 4.500l12 7.500-12 7.500z" />}</svg></button>
        <span className="track"><i aria-hidden="true" /><input ref={slider} type="range" min="-1" max="1" step="any" defaultValue={-1} aria-label="Tijd" onInput={(e) => { setPlaying(false); at.current = Number(e.currentTarget.value); }} /></span>
        <output ref={said} />
      </div>
      {!ready && !flat && <p className="loading" role="status"><span>De planeten komen eraan</span></p>}
    </section>
  );
}
