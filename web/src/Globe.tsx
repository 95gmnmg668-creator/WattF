import { useEffect, useRef } from 'react';
import type { Heavens, Light, Name } from '../../shared/heavens.ts';
import jupiter from './planets/jupiter.jpg';
import mars from './planets/mars.jpg';
import mercury from './planets/mercury.jpg';
import moon from './planets/moon.jpg';
import ring from './planets/ring.png';
import saturn from './planets/saturn.jpg';
import sun from './planets/sun.jpg';
import venus from './planets/venus.jpg';

export const MAPS: Record<Name, string> = { Zon: sun, Maan: moon, Venus: venus, Jupiter: jupiter, Mars: mars, Saturnus: saturn, Mercurius: mercury };
/** The part of the map that faces us. The moon always shows the same side; for Jupiter it is the side with the red spot. */
const FACING: Partial<Record<Name, number>> = { Jupiter: 0.37, Mars: 0.4 };
export const RING_MAP = ring;
/** The rings reach this far, in radii of Saturn. */
const RINGS = 2.27, FROM = 1.15;
const RAD = Math.PI / 180;

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
const loaded = new Map<string, Promise<Pixels>>();
export function pixels(url: string): Promise<Pixels> {
  let found = loaded.get(url);
  if (!found) {
    found = (async () => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), c = canvas.getContext('2d')!;
      c.drawImage(image, 0, 0);
      return c.getImageData(0, 0, image.width, image.height);
    })();
    loaded.set(url, found);
  }
  return found;
}

export type Look = Pick<Light, 'name' | 'lit' | 'right' | 'tilt'> & Pick<Heavens, 'red' | 'bite'>;

/** A real map wrapped around a ball, lit from where the sun is. `r` is the radius in pixels, from the middle of the picture. */
export function paint(out: Pixels, map: Pixels, rings: Pixels | null, r: number, { name, lit, right, tilt, red, bite }: Look) {
  const cx = out.width / 2, cy = out.height / 2, own = name === 'Zon', turn = FACING[name] ?? 0.5;
  // angle between the sun and us, seen from there
  const phase = Math.acos(Math.min(1, Math.max(-1, 2 * lit - 1))), sx = (right ? 1 : -1) * Math.sin(phase), sz = Math.cos(phase);
  const sinT = Math.sin(tilt * RAD), cosT = Math.cos(tilt * RAD);
  for (let py = 0; py < out.height; py++) for (let px = 0; px < out.width; px++) {
    const x = (px + 0.5 - cx) / r, y = (cy - py - 0.5) / r, d = Math.hypot(x, y), at = (py * out.width + px) * 4;
    let R = 0, G = 0, B = 0, A = 0;
    const edge = Math.min(1, (1 - d) * r + 0.5);
    if (edge > 0) {
      const k = d > 0.999 ? 0.999 / d : 1, X = x * k, Y = y * k, Z = Math.sqrt(1 - X * X - Y * Y), up = Y * cosT + Z * sinT, front = Z * cosT - Y * sinT;
      const u = (((turn + Math.atan2(X, front) / (2 * Math.PI)) % 1) + 1) % 1, v = 0.5 - Math.asin(Math.max(-1, Math.min(1, up))) / Math.PI;
      // the average of a few points when the picture is smaller than the map
      const step = Math.max(1, Math.round(map.width / (2 * Math.PI * r))), mx = Math.floor(u * map.width), my = Math.min(map.height - 1, Math.floor(v * map.height)), many = Math.min(4, step);
      for (let i = 0; i < many; i++) for (let j = 0; j < many; j++) {
        const m = (Math.min(map.height - 1, my + Math.floor((j * step) / many)) * map.width + ((mx + Math.floor((i * step) / many)) % map.width)) * 4;
        R += map.data[m]!; G += map.data[m + 1]!; B += map.data[m + 2]!;
      }
      const facing = X * sx + Z * sz;
      // the dusty moon is almost as bright at its edge, a planet with an atmosphere is not
      const shine = own ? 0.6 + 0.4 * Z : facing <= 0 ? 0 : name === 'Maan' ? Math.min(1, facing * 6) * (0.82 + 0.18 * facing) * 1.12 : facing ** 0.6 * 1.12, dark = own ? 0 : 0.03, f = (dark + shine) / (many * many);
      R *= f; G *= f; B *= f;
      // the unlit side is as dark as the sky around it
      A = edge * (own ? 1 : Math.max(0.15, Math.min(1, (dark + shine) * 3)));
      if (own) { R = R * 0.6 + 102 * Z ** 0.3; G = G * 0.6 + 82 * Z ** 0.4; B = B * 0.6 + 30 * Z; }
      if (red) { R *= 0.75; G *= 0.32; B *= 0.2; }
      if (bite) {
        const over = Math.min(1, Math.max(0, (bite.size - Math.hypot(x - bite.x, y - bite.y)) * r + 0.5));
        A *= 1 - over;
      }
    }
    if (rings) {
      const far = Math.hypot(x, y / Math.max(0.04, Math.abs(sinT))), place = (far / RINGS) * (rings.width - 1);
      // the near half lies in front of the planet, the far half behind it
      if (far > FROM && far < RINGS && (d > 1 || (y < 0) === (sinT > 0))) {
        const m = Math.floor(place) * 4, a = (rings.data[m + 3]! / 255) * Math.min(1, (RINGS - far) * r), left = A * (1 - a), all = a + left;
        if (all > 0) { R = (rings.data[m]! * 1.7 * a + R * left) / all; G = (rings.data[m + 1]! * 1.65 * a + G * left) / all; B = (rings.data[m + 2]! * 1.5 * a + B * left) / all; A = all; }
      }
    }
    out.data[at] = R; out.data[at + 1] = G; out.data[at + 2] = B; out.data[at + 3] = A * 255;
  }
}

/** A planet, the moon or the sun as it really looks. `size` is the width of the ball in rem; the rings stick out. */
export function Globe({ light: { name, lit, right, tilt }, red, bite, size }: { light: Pick<Light, 'name' | 'lit' | 'right' | 'tilt'>; size: number } & Pick<Heavens, 'red' | 'bite'>) {
  const canvas = useRef<HTMLCanvasElement>(null), wide = name === 'Saturnus' ? RINGS + 0.05 : 1.04;
  const phase = Math.round(lit * 100) / 100, lean = Math.round(tilt * 2) / 2, x = bite?.x, y = bite?.y, over = bite?.size;
  useEffect(() => {
    let stopped = false;
    void Promise.all([pixels(MAPS[name]), name === 'Saturnus' ? pixels(ring) : null]).then(([map, rings]) => {
      const c = canvas.current;
      if (stopped || !c) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), r = (size * rem * Math.min(3, Math.max(2, devicePixelRatio))) / 2;
      c.width = Math.ceil(r * 2 * wide);
      c.height = Math.ceil(r * 2 * 1.04);
      const image = new ImageData(c.width, c.height);
      paint(image, map, rings, r, { name, lit: phase, right, tilt: lean, red, ...(x != null && y != null && over != null && { bite: { x, y, size: over } }) });
      c.getContext('2d')!.putImageData(image, 0, 0);
    });
    return () => { stopped = true; };
  }, [name, phase, right, lean, red, x, y, over, size, wide]);
  return <canvas ref={canvas} className="globe" aria-hidden="true" style={{ width: `${size * wide}rem`, height: `${size * 1.04}rem` }} />;
}

/** One shooting star: a thin trail that ends in a bright, slightly green head. */
export const Meteor = ({ size }: { size: number }) => (
  <svg className="globe" aria-hidden="true" viewBox="0 0 100 100" style={{ width: `${size}rem`, height: `${size}rem` }}>
    <defs><linearGradient id="trail" gradientUnits="userSpaceOnUse" x1="92" y1="14" x2="14" y2="80"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.7" stopColor="#cfe9e2" stopOpacity="0.75" /><stop offset="1" stopColor="#fff" /></linearGradient><radialGradient id="head"><stop offset="0" stopColor="#fff" /><stop offset="0.35" stopColor="#c9f5e2" stopOpacity="0.7" /><stop offset="1" stopColor="#9fe8d0" stopOpacity="0" /></radialGradient></defs>
    <path d="M92 14L12.500 78.500Q12 82 15.500 81.500Z" fill="url(#trail)" /><circle cx="15" cy="79" r="9" fill="url(#head)" />
  </svg>
);
