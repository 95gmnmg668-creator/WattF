import * as THREE from 'three';

// A salute to Jean-Luc Picard. Built here from a few balls and tubes, not taken from an existing model.

const PASS = 11, WARP = 0.7;

const paint = (color: number, own = 0) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace) }, own: { value: own } },
  vertexShader: 'varying vec3 vN,vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(transpose(inverse(modelMatrix)))*normal);gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader: 'varying vec3 vN,vW;uniform vec3 color;uniform float own;void main(){float l=max(dot(normalize(vN),normalize(-vW)),0.);gl_FragColor=vec4(color*mix(.3+.8*l,1.,own),1.);}'
});

/** Nose along +x, top along +y, about two long. */
function build() {
  const ship = new THREE.Group(), hull = paint(0xb9c4cf), dark = paint(0x8593a3), blue = paint(0x6fb4ff, 1), red = paint(0xff5a3c, 1), ball = new THREE.SphereGeometry(1, 40, 24);
  const add = (material: THREE.Material, [x, y, z]: number[], [a, b, c]: number[], lean = 0) => {
    const part = new THREE.Mesh(ball, material);
    part.position.set(x!, y!, z!);
    part.scale.set(a!, b!, c!);
    part.rotation.z = lean;
    ship.add(part);
    return part;
  };
  // the saucer is wider than it is long
  add(hull, [0.42, 0.17, 0], [0.56, 0.055, 0.72]);
  add(hull, [0.4, 0.205, 0], [0.3, 0.05, 0.36]);
  add(dark, [0.38, 0.25, 0], [0.09, 0.025, 0.07]);
  // the neck runs down to the body behind it
  add(dark, [0.02, 0.05, 0], [0.26, 0.13, 0.085], -0.45);
  add(hull, [-0.3, -0.1, 0], [0.52, 0.12, 0.15]);
  add(red, [0.2, -0.1, 0], [0.03, 0.065, 0.085]);
  for (const side of [-1, 1]) {
    const arm = add(dark, [-0.5, -0.06, side * 0.24], [0.15, 0.03, 0.2]);
    arm.rotation.x = side * 0.35;
    add(hull, [-0.62, 0, side * 0.42], [0.5, 0.055, 0.07]);
    add(blue, [-0.64, 0.004, side * 0.447], [0.42, 0.026, 0.055]);
    add(red, [-0.17, 0.004, side * 0.42], [0.06, 0.042, 0.055]);
  }
  return ship;
}

export interface Ship { move: (dt: number) => void; busy: () => boolean; launch: (camera: THREE.PerspectiveCamera, far: number) => void }

/** Crosses the sky far behind everything, small, and then jumps away. */
export function shipIn(scene: THREE.Scene): Ship {
  let ship: THREE.Group | null = null, time = Infinity, size = 1;
  const from = new THREE.Vector3(), way = new THREE.Vector3();
  return {
    busy: () => time < PASS + WARP,
    launch(camera, far) {
      if (!ship) scene.add(ship = build());
      const at = (x: number, y: number) => new THREE.Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
      from.copy(at(-1.15, 0.5)).multiplyScalar(far * 1.7).add(camera.position);
      way.copy(at(0.5, 0.66)).multiplyScalar(far * 2.1).add(camera.position).sub(from);
      size = far * 1.8 * Math.tan((camera.fov * Math.PI) / 360) * 0.075 * Math.min(1.3, Math.max(0.75, camera.aspect));
      // seen a little from above, with its nose where it is going
      const ahead = way.clone().normalize(), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).addScaledVector(at(0, 0), -0.55), side = new THREE.Vector3().crossVectors(ahead, up).normalize();
      ship.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ahead, side.clone().cross(ahead), side));
      time = 0;
    },
    move(dt) {
      if (!ship || time >= PASS + WARP) return;
      time += dt;
      const jump = Math.max(0, time - PASS) / WARP;
      ship.visible = jump < 1;
      ship.scale.set(size * (1 + 16 * jump ** 2), size * (1 - 0.85 * jump), size * (1 - 0.85 * jump));
      ship.position.copy(from).addScaledVector(way, Math.min(1, time / PASS) + jump ** 3 * 1.6);
    }
  };
}
