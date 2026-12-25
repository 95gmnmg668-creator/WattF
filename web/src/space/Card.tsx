import { useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';

export interface Told { name: string; text: string; note?: string | undefined; /** Who made the picture: stays in view when only the name is left. */ credit?: string | undefined; facts: [string, string][]; /** Numbers that keep changing are not read out loud. */ quiet?: boolean; kind: string }

/** A glass card with the words. Slide it down, or tap its top, and only the name is left, so that you see all of the picture. */
export function Card({ words, gone, low, tuck, children }: { words: Told; gone: boolean; low: boolean; tuck: (low: boolean) => void; children?: ReactNode }) {
  const card = useRef<HTMLDivElement>(null), all = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null), more = useRef<HTMLDivElement>(null);
  const hold = useRef<{ id: number; y: number; from: number; at: number; when: number; speed: number; moved: boolean; top: boolean } | null>(null), tapped = useRef(-1e4);

  // the height is known beforehand, so that it can move from one to the other
  useLayoutEffect(() => {
    const measure = () => {
      card.current!.style.setProperty('--full', `${all.current!.offsetHeight}px`);
      card.current!.style.setProperty('--head', `${head.current!.offsetHeight}px`);
      more.current!.classList.toggle('long', more.current!.scrollHeight > more.current!.clientHeight + 1);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(all.current!);
    watch.observe(head.current!);
    return () => watch.disconnect();
  }, []);

  const down = (e: PointerEvent) => {
    const target = e.target as HTMLElement;
    // a long text scrolls, and then only the top slides
    if (hold.current || e.button || target.closest('.go') || target.closest('.long')) return;
    hold.current = { id: e.pointerId, y: e.clientY, from: card.current!.offsetHeight, at: e.clientY, when: e.timeStamp, speed: 0, moved: false, top: head.current!.contains(target) };
  };
  const drag = (e: PointerEvent) => {
    const h = hold.current, c = card.current!;
    if (h?.id !== e.pointerId) return;
    if (!h.moved && Math.abs(e.clientY - h.y) < 6) return;
    if (!h.moved) { h.moved = true; c.setPointerCapture(e.pointerId); c.classList.add('held'); }
    const dt = Math.max(1, e.timeStamp - h.when);
    h.speed += ((e.clientY - h.at) / dt - h.speed) * Math.min(1, dt / 40);
    h.at = e.clientY;
    h.when = e.timeStamp;
    const least = head.current!.offsetHeight, most = all.current!.offsetHeight, wish = h.from - (e.clientY - h.y);
    // it gives a little at the ends
    c.style.height = `${wish > most ? most + (wish - most) * 0.15 : wish < least ? least - (least - wish) * 0.15 : wish}px`;
    more.current!.style.opacity = String(Math.max(0, Math.min(1, (wish - least) / Math.max(1, (most - least) * 0.6))));
  };
  const up = (e: PointerEvent) => {
    const h = hold.current, c = card.current!;
    if (h?.id !== e.pointerId) return;
    hold.current = null;
    if (!h.moved) {
      if (h.top && e.type === 'pointerup') { tapped.current = e.timeStamp; tuck(!low); }
      return;
    }
    // some browsers send a click after a slide as well
    tapped.current = e.timeStamp;
    const least = head.current!.offsetHeight, most = all.current!.offsetHeight, speed = e.timeStamp - h.when > 80 ? 0 : h.speed;
    // where it would come to rest
    tuck(c.offsetHeight - speed * 160 < (least + most) / 2);
    c.classList.remove('held');
    c.style.height = '';
    more.current!.style.opacity = '';
  };

  return (
    <div ref={card} className={`about ${words.kind}${low ? ' low' : ''}${gone ? ' old' : ''}`} inert={gone} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up}>
      <div ref={all} className="all" aria-live={gone || words.quiet ? undefined : 'polite'}>
        <div ref={head} className="head">
          <button type="button" className="grip" aria-label={low ? 'Toon de uitleg' : 'Verberg de uitleg'} aria-expanded={!low} onClick={(e) => { if (!e.detail || e.timeStamp - tapped.current > 500) tuck(!low); }} />
          <h1 key={words.name} className="said">{words.name}</h1>
          {words.credit && <small className="by" aria-hidden={!low}>Beeld: {words.credit}</small>}
        </div>
        <div ref={more} className="more" inert={low}>
          <div key={words.name} className="said">
            <p>{words.text}</p>
            {words.facts.length > 0 && <dl>{words.facts.map(([what, value]) => <div key={what}><dt>{what}</dt><dd>{value}</dd></div>)}</dl>}
            {children}
            {words.note && <small>{words.note}</small>}
          </div>
        </div>
      </div>
    </div>
  );
}
