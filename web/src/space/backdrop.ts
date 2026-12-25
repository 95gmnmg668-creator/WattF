import * as THREE from 'three';
import { milkyWay } from './shaders.ts';
import stars from './stars.json';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** The Milky Way, drawn once on a dome, and the real stars in front of it. */
export function backdropOf(renderer: THREE.WebGLRenderer, camera: THREE.Camera, fromDegrees: (ra: number, dec: number) => THREE.Vector3, dotLook: THREE.ShaderMaterial) {
  const target = new THREE.WebGLRenderTarget(2048, 1024), once = new THREE.Scene(), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), milkyWay(fromDegrees(192.86, 27.13).normalize(), fromDegrees(266.4, -28.94).normalize()));
  sheet.frustumCulled = false;
  once.add(sheet);
  renderer.setRenderTarget(target);
  renderer.render(once, camera);
  renderer.setRenderTarget(null);
  sheet.geometry.dispose();
  sheet.material.dispose();
  target.texture.wrapS = THREE.RepeatWrapping;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), new THREE.MeshBasicMaterial({ map: target.texture, side: THREE.BackSide, depthWrite: false }));
  dome.renderOrder = -2;

  const many = stars.length, at = new Float32Array(many * 3), tint = new Float32Array(many * 3), wide = new Float32Array(many);
  (stars as [number, number, number, number][]).forEach(([ra, dec, magnitude, color], i) => {
    fromDegrees(ra, dec).normalize().multiplyScalar(850).toArray(at, i * 3);
    const t = clamp((color + 0.3) / 1.9, 0, 1), f = clamp(10 ** (-0.15 * (magnitude - 1.6)), 0.24, 1.4);
    new THREE.Color(0.7 + 0.3 * Math.min(1, t * 2), 0.8 + 0.14 * (1 - Math.abs(t - 0.4)), 1 - 0.42 * t).multiplyScalar(f).toArray(tint, i * 3);
    wide[i] = clamp(4.6 - 0.52 * magnitude, 1.7, 6);
  });
  const g = new THREE.BufferGeometry();
  for (const [name, values, n] of [['position', at, 3], ['tint', tint, 3], ['wide', wide, 1]] as const) g.setAttribute(name, new THREE.BufferAttribute(values, n));
  const dots = new THREE.Points(g, dotLook);
  dots.renderOrder = -1;
  dots.frustumCulled = false;
  return { dome, dots, target };
}
