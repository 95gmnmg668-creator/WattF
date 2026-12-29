import { type AstroTime, type Body, RotateVector, Rotation_EQJ_ECL, RotationAxis, Vector } from 'astronomy-engine';
import * as THREE from 'three';

const V3 = THREE.Vector3, RAD = Math.PI / 180, toScene = Rotation_EQJ_ECL();
/** From directions in the sky to the drawing: the orbit of the earth lies flat. */
export const fromVector = (v: Vector) => { const e = RotateVector(toScene, v); return new V3(e.x, e.z, -e.y); };
/** The same for a place among the stars. */
export const fromPlace = (ra: number, dec: number, time: AstroTime) => fromVector(new Vector(Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD), time));

/** Puts a ball as it stands at that time: its axis tilted, and turned to the right hour. Gives its north. */
export function stand(ball: THREE.Object3D, body: Body, time: AstroTime) {
  const axis = RotationAxis(body, time), n = fromVector(axis.north).normalize(), ra = axis.ra * 15 * RAD, q = fromVector(new Vector(-Math.sin(ra), Math.cos(ra), 0, time)).normalize(), w = axis.spin * RAD;
  const m = q.clone().multiplyScalar(Math.cos(w)).add(new V3().crossVectors(n, q).multiplyScalar(Math.sin(w)));
  ball.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(m, n, new V3().crossVectors(m, n)));
  return n;
}
