import * as THREE from 'three';
import type { Thing, View } from './things.ts';

const V3 = THREE.Vector3;

/** From where you see something in this direction. */
export const from = (d: THREE.Vector3) => ({ turn: Math.atan2(-d.x, -d.z), high: Math.asin(-d.y) });

/** A good side to look from: at an angle to the sunlight, and rather on the side from where the slow turning brings more of it into view. */
export function angle(t: Thing, now: number, earth: THREE.Vector3): Omit<View, 'far'> {
  if (t.id === 'Sun') return { turn: now + 0.5, high: 0.12 };
  if (t.id === 'Moon') {
    // as we see it, with the light as it is now; only a new moon is better from another side
    const d = t.home.clone().sub(earth).normalize();
    if (d.angleTo(t.home) < 1.95) return from(d);
  }
  const p = t.home, toSun = Math.atan2(-p.x, -p.z), sunny = p.clone().negate().normalize();
  let best = { turn: toSun - 0.9, high: 0.13 };
  if (t.rings) {
    // on the lit side of the rings, and not right along their edge
    const side = Math.sign(sunny.dot(t.pole)) || 1;
    let worst = Infinity;
    for (let a = -1.15; a <= 1.15; a += 0.05) for (let h = -0.6; h <= 0.6; h += 0.05) {
      const c = Math.cos(h), d = new V3(Math.sin(toSun + a) * c, Math.sin(h), Math.cos(toSun + a) * c), off = Math.abs(d.dot(t.pole) * side - 0.33) * 3 + Math.abs(d.angleTo(sunny) - 0.9) + (a > 0 ? 0.06 : 0) + Math.abs(h) * 0.3;
      if (off < worst) { worst = off; best = { turn: toSun + a, high: h }; }
    }
    return best;
  }
  // rather a side with something special on it, as long as the sun shines there
  let most = 0.35;
  for (let a = -1.25; a <= 1.25; a += 0.05) {
    const d = new V3(Math.sin(toSun + a) * 0.99, 0.13, Math.cos(toSun + a) * 0.99);
    let score = -Math.abs(Math.abs(a) - 0.9) * 0.5 - (a > 0 ? 0.06 : 0);
    t.marks.forEach(({ at }, i) => { const w = at.clone().applyQuaternion(t.ball.quaternion), seen = w.dot(d); if (seen > 0.4 && w.dot(sunny) > 0.12) score += (i ? 0.35 : 0.9) * Math.min(seen, 0.85); });
    if (score > most) { most = score; best = { turn: toSun + a, high: 0.13 }; }
  }
  return best;
}

/** The whole from a side where no large planet stands right in front of the camera, and preferably close to the present one. */
export function clear(now: number, large: THREE.Vector3[]) {
  let best = now, worst = Infinity;
  for (let a = -Math.PI; a < Math.PI; a += 0.1) {
    const x = Math.sin(now + a), z = Math.cos(now + a), front = large.map((p) => (p.x * x + p.z * z) / 40);
    const score = Math.max(...front) + Math.abs(a) * 0.06;
    if (score < worst) { worst = score; best = now + a; }
  }
  return best;
}
