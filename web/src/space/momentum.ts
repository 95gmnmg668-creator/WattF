import * as THREE from 'three';

const V3 = THREE.Vector3;
/** A turn as an axis with its angle as length. */
function asAxis(q: THREE.Quaternion, out: THREE.Vector3) {
  const s = q.w < 0 ? -1 : 1, l = Math.hypot(q.x, q.y, q.z);
  return out.set(q.x, q.y, q.z).multiplyScalar(l < 1e-9 ? 2 * s : (s * 2 * Math.atan2(l, s * q.w)) / l);
}

/**
 * From one way of looking to the next without a jolt: what is left of the turning goes on by itself and comes to rest.
 * `left` is how far the picture is still turned away, `spin` how fast it turned.
 */
export function momentumOf(camera: THREE.Camera) {
  let carry = false;
  const left = new V3(), spin = new V3(), turning = new V3(), before = new THREE.Quaternion(), step = new THREE.Quaternion();
  return {
    /** From the next picture on you look another way. */
    carry() { carry = true; },
    /** Call this once the camera has been turned for the picture. */
    move(dt: number) {
      if (carry) { carry = false; asAxis(step.copy(camera.quaternion).invert().premultiply(before), left); } else if (dt > 0 && left.lengthSq() < 1e-10) left.set(0, 0, 0);
      if (left.lengthSq() > 0) {
        const pull = 2.4, a = turning.copy(spin).addScaledVector(left, pull), fade = Math.exp(-pull * dt);
        left.addScaledVector(a, dt).multiplyScalar(fade);
        spin.addScaledVector(a, -pull * dt).multiplyScalar(fade);
        const l = left.length();
        if (l > 1e-6) camera.quaternion.premultiply(step.setFromAxisAngle(turning.copy(left).divideScalar(l), l));
      } else if (dt > 0) asAxis(step.copy(before).invert().premultiply(camera.quaternion), spin).divideScalar(dt);
      before.copy(camera.quaternion);
    }
  };
}
