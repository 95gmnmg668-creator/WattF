import { Body, GeoMoon, HelioVector, MakeTime, type AstroTime, type Vector } from 'astronomy-engine';
import * as THREE from 'three';
import PLACES from './artemis.json' with { type: 'json' };

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** 1 April 2026, 18:35 in Florida. The path starts almost five hours later, and ends where Orion meets the air. */
export const LAUNCH = Date.parse('2026-04-01T22:35:00Z');
/** Minutes since the launch, the place, the height above the earth and the moon in kilometres, and the speed in kilometres per second. The place is along the line to the moon, along its movement and above that, in distances between the earth and the moon: so the moon is held still. */
const PATH = PLACES as [number, number, number, number, number, number, number][];

/** What the numbers on the card say. */
export interface Live { day: number; earth: number; moon: number; /** In kilometres per hour. */ speed: number; phase: 'round' | 'out' | 'behind' | 'back' | 'home' }

/** When Orion was closest to the moon. */
export const CLOSEST = PATH.reduce((a, b) => (b[5] < a[5] ? b : a))[0];

/** And at which place in the list. */
export const CLOSEST_AT = PATH.findIndex((p) => p[0] === CLOSEST);

/** The numbers at a place in the list. In between they are reckoned out. */
export function liveAt(i: number): Live {
  const n = clamp(Math.floor(i), 0, PATH.length - 2), k = clamp(i - n, 0, 1), [a, b] = [PATH[n]!, PATH[n + 1]!], of = (j: number) => a[j]! + (b[j]! - a[j]!) * k, minutes = of(0), earth = of(4), moon = of(5);
  return { day: Math.floor(minutes / 1440) + 1, earth, moon, speed: of(6) * 3600, phase: minutes < 1515 ? 'round' : moon < 45_000 ? 'behind' : minutes < CLOSEST ? 'out' : earth < 12_000 ? 'home' : 'back' };
}

/** The way there and back in the drawing. The earth and the moon are far too large in it, so close to them the path goes around at more distance. */
export function loopOf(earth: THREE.Vector3, sizes: { earth: number; moon: number }, fromVector: (v: Vector) => THREE.Vector3) {
  const at = (minutes: number): AstroTime => MakeTime(new Date(LAUNCH + minutes * 60_000)), flat = (v: THREE.Vector3) => Math.atan2(v.x, v.z), far = sizes.earth * 10;
  // turned as a whole, so that the sun of the drawing stands where the sun stood then
  const turn = flat(earth.clone().negate()) - flat(fromVector(HelioVector(Body.Earth, at(CLOSEST))).negate()), then = (minutes: number) => fromVector(GeoMoon(at(minutes))).applyAxisAngle(UP, turn);
  const x = then(CLOSEST).normalize(), z = x.clone().cross(then(CLOSEST + 60)).normalize(), y = z.clone().cross(x), moon = earth.clone().addScaledVector(x, far);
  const points = PATH.map(([, a, b, c]) => {
    const p = earth.clone().addScaledVector(x, a * far).addScaledVector(y, b * far).addScaledVector(z, c * far), out = p.clone();
    for (const [middle, room] of [[earth, sizes.earth * 1.06], [moon, sizes.moon * 2]] as const) { const d = p.clone().sub(middle), l = d.length(); out.addScaledVector(d, (Math.hypot(l, room) - l) / l); }
    return out;
  });
  /** The place on the path, without corners. */
  const place = (i: number, out = new V3()) => {
    const n = clamp(Math.floor(i), 0, points.length - 2), k = clamp(i - n, 0, 1), [a, b, c, d] = [points[Math.max(0, n - 1)]!, points[n]!, points[n + 1]!, points[Math.min(points.length - 1, n + 2)]!];
    const [ta, tb, tc, td] = [PATH[Math.max(0, n - 1)]![0], PATH[n]![0], PATH[n + 1]![0], PATH[Math.min(points.length - 1, n + 2)]![0]], step = tc - tb, k2 = k * k, k3 = k2 * k;
    out.copy(b).multiplyScalar(2 * k3 - 3 * k2 + 1).addScaledVector(c, 3 * k2 - 2 * k3);
    for (const [from, to, share] of [[a, c, ((k3 - 2 * k2 + k) * step) / (tc - ta)], [b, d, ((k3 - k2) * step) / (td - tb)]] as const) out.addScaledVector(to, share).addScaledVector(from, -share);
    return out;
  };
  // ten days in one go: partly by the clock, partly by the way you go, and slower around the moon
  const FINE = 16, spent = [0], total = PATH.at(-1)![0] - PATH[0]![0], here = new V3(), before = place(0);
  for (let n = 1; n <= (points.length - 1) * FINE; n++) {
    place(n / FINE, here);
    const i = Math.floor((n - 0.5) / FINE), hours = (PATH[i + 1]![0] - PATH[i]![0]) / FINE / total, near = clamp(1 - here.distanceTo(moon) / (far * 0.3), 0, 1);
    spent.push(spent[n - 1]! + 0.5 * hours + 0.2 * (here.distanceTo(before) / far) * (1 + 3.2 * near));
    before.copy(here);
  }
  return {
    moon, place, last: points.length - 1,
    /** Which place in the list belongs to this part of the ride. */
    when(part: number) {
      const wish = clamp(part, 0, 1) * spent.at(-1)!;
      let a = 0, b = spent.length - 1;
      while (b - a > 1) { const m = (a + b) >> 1; if (spent[m]! <= wish) a = m; else b = m; }
      return (a + (wish - spent[a]!) / (spent[b]! - spent[a]!)) / FINE;
    },
    /** Orion keeps its tail to the sun, for its wings. */
    sun: earth.clone().negate().normalize()
  };
}
export type Loop = ReturnType<typeof loopOf>;
