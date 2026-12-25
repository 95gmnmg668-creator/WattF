/** What fingers, a mouse and a wheel do, in dots of the picture. */
export interface Wishes {
  /** Something touches the picture. */
  touch: () => void;
  /** The first finger lands. */
  down: () => void;
  drag: (dx: number, dy: number) => void;
  /** Below 1 is closer by, towards that spot. */
  zoom: (factor: number, x: number, y: number) => void;
  tap: (x: number, y: number) => void;
}

/** Listens to the picture, until `stop`. */
export function handsOn(canvas: HTMLCanvasElement, wishes: Wishes) {
  const fingers = new Map<number, { x: number; y: number }>();
  let pinch = 0, tap: { x: number; y: number; t: number } | null = null;
  const where = (e: MouseEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function down(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, where(e));
    wishes.touch();
    tap = fingers.size === 1 ? { ...where(e), t: e.timeStamp } : null;
    pinch = 0;
    wishes.down();
  }
  function move(e: PointerEvent) {
    const f = fingers.get(e.pointerId), to = where(e);
    if (!f) return;
    const dx = to.x - f.x, dy = to.y - f.y;
    Object.assign(f, to);
    if (tap && Math.hypot(f.x - tap.x, f.y - tap.y) > 9) tap = null;
    wishes.touch();
    if (fingers.size === 1) { if (!tap) wishes.drag(dx, dy); return; }
    if (fingers.size !== 2) return;
    const [a, b] = [...fingers.values()] as [typeof f, typeof f], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) wishes.zoom((pinch / d) ** 1.25, (a.x + b.x) / 2, (a.y + b.y) / 2);
    pinch = d;
  }
  function up(e: PointerEvent) {
    fingers.delete(e.pointerId);
    pinch = 0;
    const was = tap;
    tap = null;
    // by the time of the event itself, because a slow screen hears of it late
    if (e.type === 'pointerup' && was && e.timeStamp - was.t < 450) wishes.tap(was.x, was.y);
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    const { x, y } = where(e);
    wishes.zoom(Math.exp(Math.min(120, Math.max(-120, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.0022)), x, y);
  }
  const heard = new AbortController(), on = { signal: heard.signal };
  canvas.addEventListener('pointerdown', down, on);
  canvas.addEventListener('pointermove', move, on);
  canvas.addEventListener('pointerup', up, on);
  canvas.addEventListener('pointercancel', up, on);
  canvas.addEventListener('wheel', wheel, { ...on, passive: false });
  return { /** Whether something is still touching it. */ busy: () => fingers.size > 0, stop: () => heard.abort() };
}
