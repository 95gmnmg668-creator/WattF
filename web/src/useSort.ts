import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';

/** A finger that rests on the grip for a moment has not moved anything yet. */
const SLOP = 4;
/** This close to the edge the list scrolls along, in pixels. */
const EDGE = 56;

interface Drag { id: string; ids: string[]; from: number; to: number; height: number; /** How far the row stands from its own place. */ shift: number }
interface Hold { id: string; pointer: number; row: HTMLElement; x: number; y: number; /** From the top of the row to the finger. */ grab: number; /** Tops and heights of the rows before anything moved. */ slots: { top: number; height: number }[] | null }

/** The element that scrolls the list: the list itself on the wall, everything around it on a phone. */
function scroller(from: HTMLElement): HTMLElement {
  for (let e = from.parentElement; e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  return document.documentElement;
}

/**
 * Rows that can be dragged up and down by their grip, with a finger, a mouse or the arrow keys. The rows only shift
 * while someone drags; they change places in the page at the end, because a browser lets go of a row that moves in the page.
 */
export function useSort(list: RefObject<HTMLElement | null>, ids: string[], { begin, drop }: { /** Closes what is open below a row. */ begin: () => void; drop: (id: string, to: number) => void }) {
  const [drag, setDrag] = useState<Drag | null>(null), [said, say] = useState('');
  const hold = useRef<Hold | null>(null), now = useRef<Drag | null>(null), frame = useRef(0);
  const show = (next: Drag | null) => { now.current = next; setDrag(next); };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const follow = (h: Hold) => {
    const d = now.current, box = scroller(h.row);
    if (!d || !h.slots) return;
    const top = h.y - h.grab + box.scrollTop, own = h.slots[d.from]!, end = h.slots.at(-1)!;
    const at = Math.max(h.slots[0]!.top, Math.min(end.top + end.height - own.height, top));
    let to = d.from;
    h.slots.forEach((s, i) => {
      const middle = s.top + s.height / 2;
      if (i > d.from && at + own.height > middle) to = i;
      if (i < d.from && i < to && at < middle) to = i;
    });
    show({ ...d, to, shift: at - own.top });
  };

  const start = (h: Hold) => {
    flushSync(begin);
    // closing something above it moves the row away, but it stays under the finger
    const rows = [...list.current!.querySelectorAll<HTMLElement>('[data-sort]')], box = scroller(h.row);
    box.scrollTop += h.row.getBoundingClientRect().top - (h.y - h.grab);
    h.slots = rows.map((r) => { const b = r.getBoundingClientRect(); return { top: b.top + box.scrollTop, height: b.height }; });
    const from = rows.indexOf(h.row);
    show({ id: h.id, ids: rows.map((r) => r.dataset.sort!), from, to: from, height: h.slots[from]!.height, shift: 0 });
    const step = () => {
      if (hold.current !== h) return;
      const { top, bottom } = box.getBoundingClientRect(), before = box.scrollTop;
      const pull = h.y < top + EDGE ? h.y - top - EDGE : h.y > bottom - EDGE ? h.y - bottom + EDGE : 0;
      if (pull) box.scrollTop += Math.sign(pull) * Math.min(14, 1 + Math.abs(pull) / 4);
      if (box.scrollTop !== before) follow(h);
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };

  const settle = (h: Hold, change: () => void) => {
    const before = h.row.getBoundingClientRect().top;
    flushSync(change);
    const left = before - h.row.getBoundingClientRect().top;
    if (left && !matchMedia('(prefers-reduced-motion: reduce)').matches) h.row.animate([{ transform: `translateY(${left}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  };
  const finish = (keep: boolean) => {
    const h = hold.current, d = now.current;
    hold.current = null;
    cancelAnimationFrame(frame.current);
    if (h && d) settle(h, () => { show(null); if (keep && d.to !== d.from) drop(d.id, d.to); });
  };

  const grip = (id: string, name: string) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (hold.current || e.button !== 0) return;
      const row = e.currentTarget.closest<HTMLElement>('[data-sort]')!;
      e.currentTarget.setPointerCapture(e.pointerId);
      hold.current = { id, pointer: e.pointerId, row, x: e.clientX, y: e.clientY, grab: e.clientY - row.getBoundingClientRect().top, slots: null };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const h = hold.current;
      if (h?.pointer !== e.pointerId) return;
      if (!h.slots && Math.hypot(e.clientX - h.x, e.clientY - h.y) < SLOP) return;
      h.y = e.clientY;
      if (!h.slots) start(h);
      follow(h);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => { if (hold.current?.pointer === e.pointerId) finish(true); },
    onPointerCancel: (e: PointerEvent<HTMLElement>) => { if (hold.current?.pointer === e.pointerId) finish(false); },
    onLostPointerCapture: (e: PointerEvent<HTMLElement>) => { if (hold.current?.pointer === e.pointerId) finish(false); },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === 'Escape') finish(false);
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0, to = ids.indexOf(id) + step, button = e.currentTarget;
      if (!step || hold.current) return;
      e.preventDefault();
      if (to < 0 || to >= ids.length) return;
      flushSync(() => { drop(id, to); say(`${name}, plaats ${to + 1} van ${ids.length}`); });
      button.focus();
      button.scrollIntoView({ block: 'nearest' });
    }
  });

  const style = (id: string): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (id === drag.id) return { transform: `translateY(${drag.shift}px)` };
    const i = drag.ids.indexOf(id), by = i > drag.from && i <= drag.to ? -drag.height : i >= drag.to && i < drag.from ? drag.height : 0;
    return by && i >= 0 ? { transform: `translateY(${by}px)` } : undefined;
  };
  return { dragging: drag?.id ?? null, said, grip, style };
}
