import * as THREE from 'three';
import type { Craft, Mix } from './craft.ts';
import { turned } from './hangar.ts';

const V3 = THREE.Vector3, NORTH = new V3(0, 1, 0);
interface Planet { home: THREE.Vector3; size: number; pole: THREE.Vector3; rings?: unknown }
/** Where a spacecraft is, which way you look at it, and how it is turned. */
export interface Pose { at: THREE.Vector3; look: THREE.Vector3; stands: THREE.Quaternion }

const sum = (parts: [THREE.Vector3, number][]) => parts.reduce((all, [v, n]) => all.addScaledVector(v, n), new V3());
const mix = (...parts: [THREE.Vector3, number][]) => sum(parts).normalize();

/** On its own, far beyond the planets. The dish looks at the earth, as it does in reality; how it is turned around that line was chosen. */
export function alone(at: THREE.Vector3, earth: THREE.Vector3): Pose {
  const turn = Math.atan2(-at.x, -at.z) - 1.3, high = Math.sign(at.y) * 0.16, look = new V3(-Math.sin(turn) * Math.cos(high), -Math.sin(high), -Math.cos(turn) * Math.cos(high));
  return { at, look, stands: turned([0, 1, 0], mix([earth, 1], [at, -1]), [0, 0, 1], mix([NORTH, 0.8], [new V3().crossVectors(look, NORTH), 0.55])) };
}

/** Next to the sun or a planet. */
export function beside(planet: Planet, { away = 2, over = { aside: 0.9, lift: 0.64 }, beyond, turned: stands = [[0, 1, 0], { up: 1 }, [0, 0, 1], { look: -1 }] }: Craft): Pose {
  const { home, size, pole: axis, rings } = planet, atSun = home.lengthSq() === 0;
  // at the sun itself there is no direction to it, so there it was chosen
  const sun = atSun ? new V3(-0.9, -0.1, -0.42).normalize() : home.clone().negate().normalize(), flat = mix([sun, 1], [NORTH, -sun.y]), side = new V3().crossVectors(NORTH, flat).normalize();
  // at the rings on the side where the sun shines on them
  const pole = NORTH.clone().multiplyScalar(rings ? Math.sign(sun.dot(axis)) || 1 : 1), known: Record<keyof Mix, THREE.Vector3> = { sun, side, north: NORTH, pole, up: new V3(), look: new V3(), right: new V3() };
  const direction = (m: Mix) => mix(...(Object.entries(m) as [keyof Mix, number][]).map(([name, n]) => [known[name], n] as [THREE.Vector3, number]));
  let at: THREE.Vector3;
  if (beyond) {
    at = home.clone().addScaledVector(sum([[sun, -away], [side, beyond.beside[0]], [NORTH, beyond.beside[1]]]), size);
    known.look = direction(beyond.look);
    known.up = at.clone().sub(home).normalize();
  } else {
    // above the day side, with the edge of the planet below
    const out = mix([flat, Math.cos(over.aside)], [side, Math.sin(over.aside)]), ahead = mix([pole, Math.cos(over.lift)], [out, -Math.sin(over.lift)]), down = Math.acos(1 / away) - 0.17;
    known.up = mix([pole, Math.sin(over.lift)], [out, Math.cos(over.lift)]);
    at = home.clone().addScaledVector(known.up, size * away);
    known.look = mix([ahead, Math.cos(down)], [known.up, -Math.sin(down)]);
  }
  known.right.crossVectors(known.look, NORTH).normalize();
  return { at, look: known.look, stands: turned(stands[0], direction(stands[1]), stands[2], direction(stands[3])) };
}
