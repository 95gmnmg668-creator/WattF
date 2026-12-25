import * as THREE from 'three';
import type { Id } from './bodies.ts';
import type { Companion, Dot, Focus, Thing } from './things.ts';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), other = new THREE.Vector3(), spot = new THREE.Vector3();
/** Puts a name somewhere on the screen, or takes it away. */
export const put = (e: HTMLElement, x: number, y: number, on: boolean) => { e.style.opacity = on ? '1' : '0'; if (on) e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; };

/** Everything that has a name. */
export interface Named { things: Map<Id, Thing>; companions: Companion[]; travellers: { at: THREE.Vector3; sign: HTMLElement }[] }
/** What you see now. */
export interface Scenery {
  camera: THREE.Camera; onScreen: (p: THREE.Vector3, out?: THREE.Vector3) => Dot;
  width: number; height: number; rem: number; tall: boolean;
  /** Up to where names may stand above the card. */
  floor: number;
  focus: Focus; overview: boolean; flight: { t: number; then?: unknown } | null;
  /** Whether you look at things standing in one line. */
  stage: boolean;
  /** How far away you are, and from where you see all of it. */
  far: number; near: number;
}

/** Names go next to what they belong to, without getting in each other's way. */
export function placeNames({ things, companions, travellers }: Named, { camera, onScreen, width, height, rem, tall, floor, focus, overview, flight, stage, far, near }: Scenery) {
  const taken: { x: number; y: number; w: number }[] = [], line = rem * 0.45, top = rem * 4.4;
  const front = overview ? null : onScreen(focus.group.position);
  // from important to less important; what does not fit goes without its name
  for (const id of ['Jupiter', 'Saturn', 'Earth', 'Mars', 'Venus', 'Neptune', 'Uranus', 'Mercury', 'Moon', 'Sun'] as const) {
    const t = things.get(id)!, s = onScreen(t.group.position), beside = (t.rings ? 2.2 : 1) * t.pixels + 7, w = t.wide, y = s.y - line, x = s.x + beside + w < width ? s.x + beside : s.x - beside - w;
    const mine = focus.id === 'Artemis' && id !== 'Earth' && id !== 'Moon' ? false : stage ? id !== 'Sun' && (!flight || (flight.t > 0.5 && !flight.then)) : overview ? id !== 'Moon' : t !== focus && focus.id !== 'Sun' && t.pixels < 40 && (id !== 'Moon' || focus.id === 'Earth') && (!tall || y < floor);
    const hidden = front && Math.hypot(clamp(front.x, x, x + w) - front.x, s.y - front.y) < focus.pixels + 4;
    const on = mine && !hidden && t.group.visible && s.front && s.x < width && x > (overview || tall ? 0 : width * 0.45) && y > top && y < height - rem * 6.25 && !taken.some((o) => x < o.x + o.w && o.x < x + w && Math.abs(o.y - y) < rem * 1.05);
    if (on) taken.push({ x, y, w });
    put(t.label, x, y, on);
  }
  for (const { at, sign } of travellers) {
    const s = onScreen(at);
    put(sign, s.x, s.y - line, overview && s.front && s.x > 4 && s.x + sign.offsetWidth < width && s.y > top && s.y < height - rem * 6.25);
  }
  for (const { mesh, of, label: e, wide } of companions) {
    mesh.getWorldPosition(spot);
    const s = onScreen(spot, other), j = onScreen(of.group.position, other), x = s.x + 9, y = s.y - line;
    const behind = camera.position.distanceTo(spot) > camera.position.distanceTo(of.group.position) && Math.hypot(s.x - j.x, s.y - j.y) < of.pixels;
    put(e, x, y, !overview && focus === of && !flight && !behind && s.front && x + wide < width && x > (tall ? 0 : width * 0.45) && y > top && y < (tall ? floor : height * 0.85));
  }
  for (const t of things.values()) t.marks.forEach(({ at, label: e }, i) => {
    // the first right away, the others when you come closer
    if (overview || t !== focus || flight || far > near * (i ? 0.82 : 1.15)) return put(e, 0, 0, false);
    spot.copy(at).applyQuaternion(t.ball.quaternion);
    const facing = spot.dot(other.copy(camera.position).sub(t.group.position).normalize()) > 0.36, s = onScreen(spot.multiplyScalar(t.size * 1.002).add(t.group.position), other), w = e.offsetWidth, left = s.x + w > width - 6;
    e.classList.toggle('left', left);
    put(e, left ? s.x - w : s.x, s.y - line, facing && s.x > (left ? w + 6 : 6) && s.x < width - 6 && s.y > top && s.y < (tall ? floor : height * 0.86));
  });
}
