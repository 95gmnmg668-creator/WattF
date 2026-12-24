import { GeoVector, HelioVector, JupiterMoons, MakeTime, RotateVector, Rotation_EQJ_ECL, RotationAxis, Body, Vector } from 'astronomy-engine';
import * as THREE from 'three';
import { BODIES, type Id, type Info, type Spot } from './bodies.ts';
import { corona, glow, milkyWay, pebble, planet, RING, rings, starDots, sun } from './shaders.ts';
import { shipIn } from './ship.ts';
import stars from './stars.json';

const MAPS = import.meta.glob<string>('./maps/*.{jpg,webp,png}', { eager: true, query: '?url', import: 'default' });
/** The sharp ones are large, so only the planet in front of you gets them. */
const SHARPER = import.meta.glob<string>('./maps/fine/*.{jpg,webp}', { eager: true, query: '?url', import: 'default' });
const V3 = THREE.Vector3, RAD = Math.PI / 180, KM = 149_597_870.7, DAY = 86_400_000, FOV = 50, TAN = Math.tan((FOV / 2) * RAD);
/** Sharpest and coarsest picture, in dots per pixel. */
const SHARP = 2, COARSE = 0.75;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

interface Place { at: THREE.Vector3; label: HTMLElement }
interface Thing extends Info { group: THREE.Group; ball: THREE.Mesh; look: THREE.ShaderMaterial; rings?: THREE.ShaderMaterial; pole: THREE.Vector3; scale: number; pixels: number; label: HTMLElement; wide: number; marks: Place[] }
/** What you are looking at. */
type Focus = Pick<Thing, 'group' | 'size' | 'near' | 'rings' | 'pixels' | 'marks'> & { id: Spot };
interface Companion { mesh: THREE.Mesh; of: Thing; label: HTMLElement; wide: number }
interface View { turn: number; high: number; far: number }
interface Flight { /** Seconds to wait first, while the ship leaves. */ wait: number; t: number; lasts: number; from: View & { aim: THREE.Vector3 }; to: View; aim: THREE.Vector3; arc: number }

export interface SpaceOptions {
  canvas: HTMLCanvasElement;
  /** Where the names are put. */
  names: HTMLElement;
  date: number;
  /** Flies here right away. */
  start: Id;
  progress: (part: number) => void;
  ready: (pictures: Record<Id, string>) => void;
  /** Where the flight goes, null for the whole solar system. */
  focus: (id: Spot | null) => void;
  /** So close that words would stand in the way. */
  close: (close: boolean) => void;
}
export interface Space { fly: (id: Spot | null) => void; salute: () => void; stop: () => void }

const toScene = Rotation_EQJ_ECL();
/** From directions in the sky to the drawing: the orbit of the earth lies flat. */
const fromVector = (v: Vector) => { const e = RotateVector(toScene, v); return new V3(e.x, e.z, -e.y); };

/** In kilometres from the earth, and for the earth itself from the sun. */
export function distancesAt(date: number): Record<Id, number> {
  const at = new Date(date);
  return Object.fromEntries(BODIES.map(({ id }) => { const v = id === 'Earth' ? HelioVector(Body.Earth, at) : GeoVector(id as Body, at, true); return [id, Math.hypot(v.x, v.y, v.z) * KM]; })) as Record<Id, number>;
}

/** Draws the solar system of that moment on a canvas. Throws when the screen has no 3D. */
export async function openSpace({ canvas, names, date, start, progress, ready, focus: tell, close: tellClose }: SpaceOptions, signal: AbortSignal): Promise<Space> {
  const now = new Date(date), time = MakeTime(now), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fromDegrees = (ra: number, dec: number) => fromVector(new Vector(Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD), time));
  /** The direction is right, the distance is squeezed: otherwise there is only emptiness to see. */
  const placeOf = (id: Id, at: Date) => { const v = fromVector(HelioVector(id as Body, at)), r = v.length(); return v.multiplyScalar((9 * r ** 0.45) / r); };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 2000), loader = new THREE.TextureLoader(), sphere = new THREE.SphereGeometry(1, 96, 64);
  const orbits: THREE.LineBasicMaterial[] = [], lines: THREE.Line[] = [], companions: Companion[] = [], things = new Map<Id, Thing>(), backdrop: THREE.Object3D[] = [], targets: THREE.WebGLRenderTarget[] = [], textures: THREE.Texture[] = [];
  const thing = (id: Id) => things.get(id)!, halo = corona();

  function release() {
    blur();
    scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) { (o.geometry as THREE.BufferGeometry).dispose(); for (const m of [o.material].flat() as THREE.Material[]) m.dispose(); } });
    for (const t of [...textures, ...targets]) t.dispose();
    renderer.dispose();
    names.replaceChildren();
  }

  // ---------------------------------------------------------------- what there is to see
  let loaded = 0;
  const wanted = Object.keys(MAPS).length;
  async function load(url: string | undefined) {
    if (!url) return null;
    const t = await loader.loadAsync(url);
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    textures.push(t);
    // handed to the graphics chip now, so the flight does not stutter later
    if (!signal.aborted) renderer.initTexture(t);
    progress(++loaded / wanted);
    return t;
  }

  /** Names are kept apart from the picture, so they stay sharp. */
  function label(kind: string, name: string, more?: string) {
    const e = document.createElement('span');
    e.className = kind;
    e.textContent = name;
    if (more) e.append(Object.assign(document.createElement('small'), { textContent: more }));
    names.append(e);
    return e;
  }

  /** Puts a ball as it stands now: its axis tilted, and turned to the right hour. */
  function turn(mesh: THREE.Mesh, id: Id) {
    const axis = RotationAxis(id as Body, now), n = fromVector(axis.north).normalize(), ra = axis.ra * 15 * RAD, q = fromVector(new Vector(-Math.sin(ra), Math.cos(ra), 0, time)).normalize(), w = axis.spin * RAD;
    const m = q.clone().multiplyScalar(Math.cos(w)).add(new V3().crossVectors(n, q).multiplyScalar(Math.sin(w)));
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(m, n, new V3().crossVectors(m, n)));
    return n;
  }

  function orbit(id: Id, days: number) {
    const points = Array.from({ length: 257 }, (_, i) => placeOf(id, new Date(date + (i / 256) * days * DAY))), tint = new Float32Array(points.length * 3);
    // bright right behind the planet, and then slowly gone
    for (let i = 0; i < points.length; i++) tint.fill(0.1 + 0.42 * (i / points.length) ** 3, i * 3, i * 3 + 3);
    const g = new THREE.BufferGeometry().setFromPoints(points), material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), line = new THREE.Line(g.setAttribute('color', new THREE.BufferAttribute(tint, 3)), material);
    orbits.push(material);
    lines.push(line);
    scene.add(line);
  }

  function moonsOf(of: Thing) {
    const m = JupiterMoons(now);
    for (const [name, v, color] of [['Io', m.io, 0xf1dc8a], ['Europa', m.europa, 0xe9e2d6], ['Ganymedes', m.ganymede, 0xb9aa98], ['Callisto', m.callisto, 0x8f8478]] as const) {
      const p = fromVector(new Vector(v.x, v.y, v.z, time)), r = (p.length() * KM) / 71_492, mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), pebble(color));
      mesh.position.copy(p.normalize().multiplyScalar(of.size * (1 + (r - 1) ** 0.52)));
      mesh.scale.setScalar(0.042);
      of.group.add(mesh);
      companions.push({ mesh, of, label: label('companion', name), wide: 0 });
    }
  }

  async function make(info: Info) {
    const { id, size, air, year } = info, key = id.toLowerCase(), earth = id === 'Earth', saturn = id === 'Saturn', url = (name: string, kind = 'webp') => MAPS[`./maps/${name}.${kind}`];
    const [map, relief, water, clouds, lights, ring] = await Promise.all([load(url(key)), load(info.relief ? url(`${key}-relief`, 'jpg') : undefined), load(earth ? url('earth-water') : undefined), load(earth ? url('earth-clouds') : undefined), load(earth ? url('earth-night') : undefined), load(saturn ? url('rings', 'png') : undefined)]);
    if (signal.aborted) return;
    const group = new THREE.Group();
    if (id === 'Moon') group.position.copy(placeOf('Earth', now)).addScaledVector(fromVector(GeoVector(Body.Moon, now, true)).normalize(), 1.75);
    else if (year) { group.position.copy(placeOf(id, now)); orbit(id, year); }
    const ball = new THREE.Mesh(sphere), pole = turn(ball, id), centre = group.position.clone(), look = id === 'Sun' ? sun(map) : planet({ map, relief, water, clouds, lights, ring }, air, info.wind, size, pole, centre);
    if (ring) Object.assign(ring, { wrapS: THREE.ClampToEdgeWrapping, anisotropy: 1, needsUpdate: true });
    ball.material = look;
    ball.scale.set(size, size * (1 - (info.flat ?? 0)), size);
    group.add(ball);
    const made: Thing = { ...info, group, ball, look, pole, scale: 1, pixels: 0, label: label('', info.name), wide: 0, marks: (info.places ?? []).map(([name, more, lat, lon]) => ({ at: new V3(Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.sin(lat * RAD) * (1 - (info.flat ?? 0)), -Math.cos(lat * RAD) * Math.sin(lon * RAD)), label: label('place', name, more) })) };
    if (id === 'Sun') {
      const light = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), halo);
      light.scale.setScalar(size * 7);
      light.frustumCulled = false;
      light.renderOrder = 2;
      group.add(light);
      lines.push(light as unknown as THREE.Line);
    }
    if (air) {
      const reach = earth || id === 'Venus' ? 1.07 : 1.045, edge = new THREE.Mesh(sphere, glow(air, reach));
      edge.scale.copy(ball.scale).multiplyScalar(reach);
      edge.quaternion.copy(ball.quaternion);
      group.add(edge);
    }
    if (ring) {
      made.rings = rings(ring, size, pole, centre);
      const flat = new THREE.Mesh(new THREE.RingGeometry(...RING, 256, 1), made.rings);
      flat.scale.setScalar(size);
      flat.quaternion.setFromUnitVectors(new V3(0, 0, 1), pole);
      flat.renderOrder = 1;
      group.add(flat);
    }
    if (id === 'Jupiter') moonsOf(made);
    things.set(id, made);
    scene.add(group);
  }

  // ---------------------------------------------------------------- sharper when you are there
  let sharpest: { of: Thing; since: number; maps: THREE.Texture[] } | null = null;
  function blur() {
    if (!sharpest) return;
    const u = sharpest.of.look.uniforms;
    u.fine!.value = 0;
    u.sharp!.value = u.sharpRelief!.value = null;
    for (const t of sharpest.maps) { t.dispose(); (t.image as ImageBitmap | null)?.close(); }
    sharpest = null;
  }
  /** Reads a picture beside the drawing, so the movement goes on meanwhile. */
  async function sharp(url: string) {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    const t = new THREE.Texture(await createImageBitmap(picture, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
    t.flipY = false;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }
  /** One planet at a time has its sharp maps, so an ordinary tablet has room enough for them. */
  async function sharpen(of: Thing) {
    if (sharpest?.of === of) return;
    blur();
    if (!of.sharp || renderer.capabilities.maxTextureSize < 4096) return;
    const mine: NonNullable<typeof sharpest> = { of, since: 0, maps: [] }, key = of.id.toLowerCase(), gone = () => sharpest !== mine || signal.aborted;
    sharpest = mine;
    try {
      for (const [name, uniform] of [[`${key}.webp`, 'sharp'], [`${key}-relief.jpg`, 'sharpRelief']] as const) {
        const url = SHARPER[`./maps/fine/${name}`];
        if (!url) { of.look.uniforms[uniform]!.value = of.look.uniforms.relief!.value; continue; }
        const t = await sharp(url);
        if (gone()) { (t.image as ImageBitmap).close(); return; }
        mine.maps.push(t);
        renderer.initTexture(t);
        of.look.uniforms[uniform]!.value = t;
      }
      mine.since = performance.now();
    } catch { /* then the ordinary maps stay */ }
  }

  function sky() {
    const target = new THREE.WebGLRenderTarget(2048, 1024), once = new THREE.Scene(), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), milkyWay(fromDegrees(192.86, 27.13).normalize(), fromDegrees(266.4, -28.94).normalize()));
    sheet.frustumCulled = false;
    once.add(sheet);
    renderer.setRenderTarget(target);
    renderer.render(once, camera);
    renderer.setRenderTarget(null);
    sheet.geometry.dispose();
    sheet.material.dispose();
    target.texture.wrapS = THREE.RepeatWrapping;
    targets.push(target);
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
    backdrop.push(dome, dots);
    scene.add(dome, dots);
  }

  // ---------------------------------------------------------------- looking and moving
  /** What the camera turns around, at which angle and from how far. `wish` runs ahead of it. */
  const eye = { aim: new V3(), turn: -0.5, high: 0.3, far: 90 }, wish: View = { turn: -0.5, high: 0.3, far: 90 };
  let focus: Focus, host: Thing, overview = true, flight: Flight | null = null, width = 1, height = 1, rem = 16, ratio = Math.min(devicePixelRatio, SHARP), shift = 0, speed = 0, touched = 0, near = false;
  const dotLook = starDots(ratio), ship = shipIn(scene), guest: Focus = { id: 'Ship', group: ship.group, size: 0.1, pixels: 1, marks: [] };
  const tall = () => width < height, home = () => (tall() ? 27.5 / (TAN * (width / height)) : (27 / TAN) * 0.78);
  const least = (t: Focus) => t === guest ? t.size * 0.09 : t.size * 1.9;
  /** Where to look at the ship: moves along when you zoom in on a part of it. */
  const part = new V3();
  const nearby = (t: Focus) => t === guest ? t.size / (TAN * (tall() ? (width / height) * 0.86 : Math.min(width / height, 1.9) * 0.43)) : t.rings ? (2.5 * t.size) / (TAN * Math.min(0.62, width / height)) : t.size * (t.near ?? 4.4) * (tall() ? 1.18 / Math.min(1, (width / height) * 1.9) : 1);

  function measure() {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    dotLook.uniforms.ratio!.value = ratio;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    for (const t of things.values()) t.wide = t.label.offsetWidth;
    for (const m of companions) m.wide = m.label.offsetWidth;
  }

  /** A good side to look from: at an angle to the sunlight, and rather on the side from where the slow turning brings more of it into view. */
  function angle(t: Thing): Omit<View, 'far'> {
    if (t.id === 'Sun') return { turn: eye.turn + 0.5, high: 0.12 };
    const p = t.group.position, toSun = Math.atan2(-p.x, -p.z), sunny = p.clone().negate().normalize();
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
  function clear() {
    let best = eye.turn, worst = Infinity;
    for (let a = -Math.PI; a < Math.PI; a += 0.1) {
      const x = Math.sin(eye.turn + a), z = Math.cos(eye.turn + a), front = (['Jupiter', 'Saturn', 'Uranus', 'Neptune'] as const).map((id) => { const p = thing(id).group.position; return (p.x * x + p.z * z) / 40; });
      const score = Math.max(...front) + Math.abs(a) * 0.06;
      if (score < worst) { worst = score; best = eye.turn + a; }
    }
    return best;
  }

  /** Puts the ship in front of a planet, in the sunlight, and says from where it looks best. */
  function moor(at: Thing): Omit<View, 'far'> {
    const { turn: a, high } = angle(at), towards = (turn: number, h: number) => new V3(Math.sin(turn) * Math.cos(h), Math.sin(h), Math.cos(turn) * Math.cos(h)), out = towards(a, high), right = new V3(out.z, 0, -out.x).normalize();
    const sunny = Math.sign(-at.group.position.dot(right)) || 1, place = out.clone().multiplyScalar(at.size * (at.rings ? 6 : 4)).add(at.group.position);
    guest.size = Math.max(0.045, at.size * 0.13);
    ship.hold(place, right.clone().multiplyScalar(sunny * 0.8).addScaledVector(out, 0.75), new V3(0, 1, 0), guest.size);
    return { turn: a - sunny * 0.16, high: high + 0.24 };
  }

  function fly(id: Spot | null, lasts?: number) {
    if (id === 'Ship' && focus === guest) return;
    let wait = 0;
    if (id === 'Ship') host = !overview && focus.id !== 'Sun' && focus.id !== 'Ship' ? thing(focus.id) : thing('Saturn'); else if (focus === guest) { ship.leave(camera); wait = 2.2; }
    const t = id === 'Ship' ? guest : thing(id ?? 'Sun'), to: View = id === 'Ship' ? { ...moor(host), far: nearby(guest) } : id ? { ...angle(thing(id)), far: nearby(t) } : { turn: clear(), high: tall() ? 0.95 : 0.5, far: home() }, aim = id ? t.group.position : new V3();
    to.turn = eye.turn + Math.atan2(Math.sin(to.turn - eye.turn), Math.cos(to.turn - eye.turn));
    // first a bit up on the way, so that you see where you are going
    const arc = !id || eye.far > 40 ? 0 : Math.log(Math.max(1, (eye.aim.distanceTo(aim) * 1.1) / Math.max(eye.far, to.far)));
    flight = { wait: calm ? 0 : wait, t: 0, lasts: calm ? 0.01 : lasts ?? clamp(1.9 + arc * 0.5, 1.9, 3.4), from: { aim: eye.aim.clone(), turn: eye.turn, high: eye.high, far: wait ? Math.max(eye.far, nearby(guest)) : eye.far }, to, aim, arc };
    if (t !== focus && !(id === 'Ship' && sharpest?.of === host)) blur();
    focus = t;
    overview = !id;
    tell(id);
  }

  const spot = new V3(), onScreen = (p: THREE.Vector3, out = new V3()) => { out.copy(p).project(camera); return { x: ((out.x + 1) * width) / 2, y: ((1 - out.y) * height) / 2, front: out.z < 1 }; };
  /** The planet under or right next to a finger. */
  function under(x: number, y: number, room: number) {
    let best: Thing | null = null, nearest = room;
    for (const t of things.values()) {
      const s = onScreen(t.group.position), d = Math.hypot(s.x - x, s.y - y) - t.pixels;
      // the earth goes before the moon as long as they touch
      if (s.front && d < nearest - (t.id === 'Moon' && overview ? 14 : 0)) { nearest = d; best = t; }
    }
    return best;
  }

  function zoom(factor: number, x: number, y: number) {
    touched = performance.now();
    if (flight) return;
    if (factor < 1 && overview) {
      const t = under(x, y, 70);
      // from here on you zoom in on this planet
      if (t && t.id !== 'Moon' && eye.far < home() * 0.93) return fly(t.id);
    }
    wish.far = clamp(wish.far * factor, least(focus), 190);
    if (focus === guest) {
      if (factor > 1) {
        // out again: back to the whole ship, and in the end back to the planet
        part.lerp(guest.group.position, clamp((factor - 1) * 1.5, 0, 1));
        if (wish.far > nearby(guest) * 2.6) fly(host.id);
      } else {
        // in: towards the part under your finger
        const line = new V3((x / width) * 2 - 1, 1 - (y / height) * 2, 0.5).unproject(camera).sub(camera.position).normalize(), hit = ship.through(camera.position, line);
        if (hit) part.lerp(line.multiplyScalar(Math.max(0, hit.enter)).add(camera.position), 1 - factor);
      }
      return;
    }
    if (!overview && factor > 1 && wish.far > Math.max(focus.size * 26, 7)) fly(null);
  }

  const fingers = new Map<number, { x: number; y: number }>();
  let pinch = 0, tap: { x: number; y: number; t: number } | null = null;
  const where = (e: MouseEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function down(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, where(e));
    touched = performance.now();
    tap = fingers.size === 1 ? { ...where(e), t: touched } : null;
    pinch = 0;
    speed = 0;
  }
  function drag(e: PointerEvent) {
    const f = fingers.get(e.pointerId), to = where(e);
    if (!f) return;
    const dx = to.x - f.x, dy = to.y - f.y;
    Object.assign(f, to);
    if (tap && Math.hypot(f.x - tap.x, f.y - tap.y) > 9) tap = null;
    touched = performance.now();
    if (fingers.size === 1 && !tap && !flight) {
      wish.turn -= dx * 0.0062;
      speed = -dx * 0.0062;
      wish.high = clamp(wish.high + dy * 0.005, -1.45, 1.5);
    } else if (fingers.size === 2) {
      const [a, b] = [...fingers.values()] as [typeof f, typeof f], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoom((pinch / d) ** 1.25, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch = d;
    }
  }
  function up(e: PointerEvent) {
    fingers.delete(e.pointerId);
    pinch = 0;
    if (e.type === 'pointerup' && tap && performance.now() - tap.t < 450) {
      const s = ship.passing() ? onScreen(ship.group.position) : null;
      if (s?.front && Math.hypot(s.x - tap.x, s.y - tap.y) < 64) { tap = null; return fly('Ship'); }
      const t = under(tap.x, tap.y, 34);
      if (t && (t !== focus || overview)) fly(t.id);
    }
    tap = null;
  }
  const wheel = (e: WheelEvent) => { e.preventDefault(); const { x, y } = where(e); zoom(Math.exp(clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.012 : 0.0022)), x, y); };

  function move(dt: number) {
    if (flight && flight.wait > 0) {
      // step back a little to watch it go
      flight.wait -= dt;
      eye.far *= (flight.from.far / eye.far) ** (1 - Math.exp(-dt * 4));
      if (flight.wait <= 0) flight.from.far = eye.far;
    } else if (flight) {
      flight.t = Math.min(1, flight.t + dt / flight.lasts);
      const { from, to, aim, arc, t } = flight, k = ease(t);
      // close by every step counts for more, so zooming goes in proportion
      eye.far = Math.exp(Math.log(from.far) * (1 - k) + Math.log(to.far) * k + arc * Math.sin(Math.PI * k));
      // the target comes into view before you are there
      eye.aim.lerpVectors(from.aim, aim, ease(Math.min(1, t * (to.far < from.far ? 1.35 : 1.1))));
      eye.turn = from.turn + (to.turn - from.turn) * k;
      eye.high = from.high + (to.high - from.high) * k;
      Object.assign(wish, { turn: eye.turn, high: eye.high, far: eye.far });
      if (focus === guest) part.copy(eye.aim);
      if (t >= 1) { flight = null; if (!overview) void sharpen(focus.id === 'Ship' ? host : thing(focus.id)); }
    } else {
      if (!fingers.size) { wish.turn += speed; speed *= Math.exp(-dt * 3.5); }
      if (!calm && performance.now() - touched > 2500) wish.turn += dt * (overview ? 0.012 : 0.022);
      const k = 1 - Math.exp(-dt * 11);
      eye.turn += (wish.turn - eye.turn) * k;
      eye.high += (wish.high - eye.high) * k;
      eye.far *= (wish.far / eye.far) ** k;
      if (focus === guest) eye.aim.lerp(part, k);
    }
    // the words stand below or next to the planet, so it moves over a little
    shift += ((overview ? 0 : 1) - shift) * (1 - Math.exp(-dt * 2.6));
    const c = Math.cos(eye.high);
    camera.position.set(Math.sin(eye.turn) * c, Math.sin(eye.high), Math.cos(eye.turn) * c).multiplyScalar(eye.far).add(eye.aim);
    if (focus === guest && !flight) {
      // never through the hull
      const room = (ship.through(eye.aim, spot.copy(camera.position).sub(eye.aim).normalize())?.exit ?? 0) + guest.size * 0.085;
      if (eye.far < room) { camera.position.sub(eye.aim).multiplyScalar(room / eye.far).add(eye.aim); eye.far = room; wish.far = Math.max(wish.far, room); }
    }
    camera.lookAt(eye.aim);
    camera.near = Math.max(0.0005, eye.far * 0.02);
    if (tall()) camera.setViewOffset(width, height, 0, height * 0.2 * shift, width, height); else camera.setViewOffset(width, height, -width * 0.17 * shift, height * 0.05, width, height);
    camera.updateMatrixWorld();
    for (const b of backdrop) b.position.copy(camera.position);
    ship.move(dt, performance.now() / 1000, camera, (height * ratio) / (2 * TAN) * 2);
  }

  function draw(seconds: number) {
    if (focus === guest) guest.pixels = (guest.size * height * 0.6) / (eye.far * TAN * 2);
    const perPixel = (TAN * 2) / height, faint = overview ? 1 : clamp((eye.far - 4) / 30, 0.12, 1), star = thing('Sun');
    for (const o of orbits) o.opacity = faint;
    for (const t of things.values()) {
      const real = t.size / (camera.position.distanceTo(t.group.position) * perPixel);
      // from very far a planet would disappear, so there it is drawn larger
      t.scale = t === focus && !overview && !flight ? Math.max(1, t.scale * 0.9) : Math.max(1, (t.least * (tall() ? 1 : 1.25)) / real);
      if (t.id === 'Moon') t.scale = focus.id === 'Earth' || focus.id === 'Moon' ? Math.min(t.scale, 2) : 0.0001;
      t.group.scale.setScalar(t.scale);
      t.pixels = real * t.scale;
      const u = t.look.uniforms;
      u.time!.value = seconds;
      if (u.near) u.near.value = (t === focus || (focus === guest && t === host)) && !overview ? smooth(110, 330, t.pixels) : 0;
      if (t.rings) t.rings.uniforms.near!.value = u.near!.value;
      if (u.night) u.night.value = clamp((t.scale - 1) * 0.3, 0, 0.42);
      for (const l of [u, t.rings?.uniforms]) if (l?.radius) l.radius.value = t.size * t.scale;
    }
    if (sharpest?.since) sharpest.of.look.uniforms.fine!.value = smooth(0, 700, performance.now() - sharpest.since);
    halo.uniforms.time!.value = seconds;
    halo.uniforms.strength!.value = overview || focus === star ? 1 : 0.8;
    star.group.visible = true;
    const middle = onScreen(star.group.position);
    for (const t of things.values()) if (t !== star) {
      const s = onScreen(t.group.position);
      // right next to the sun a planet would only be a white spot, and another large one would draw attention away
      const lost = focus === star && !overview && Math.hypot(s.x - middle.x, s.y - middle.y) < star.pixels * 1.7, loud = t !== focus && !(focus === guest && t === host) && !overview && !flight && t.pixels > focus.pixels * 0.22;
      t.group.visible = !lost && !loud;
    }
    renderer.render(scene, camera);
    const isNear = !overview && !flight && eye.far < nearby(focus) * 0.72;
    if (isNear !== near) tellClose(near = isNear);
    placeNames();
  }

  const other = new V3();
  const put = (e: HTMLElement, x: number, y: number, on: boolean) => { e.style.opacity = on ? '1' : '0'; if (on) e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; };
  function placeNames() {
    const taken: { x: number; y: number; w: number }[] = [], line = rem * 0.45, top = rem * 4.4;
    const front = overview ? null : onScreen(focus.group.position);
    // from important to less important; what does not fit goes without its name
    for (const id of ['Jupiter', 'Saturn', 'Earth', 'Mars', 'Venus', 'Neptune', 'Uranus', 'Mercury', 'Moon', 'Sun'] as const) {
      const t = thing(id), s = onScreen(t.group.position), beside = (t.rings ? 2.2 : 1) * t.pixels + 7, w = t.wide, y = s.y - line, x = s.x + beside + w < width ? s.x + beside : s.x - beside - w;
      const mine = overview ? id !== 'Moon' : t !== focus && focus.id !== 'Sun' && t.pixels < 40 && (id !== 'Moon' || focus.id === 'Earth') && (!tall() || y < height * 0.52);
      const hidden = front && Math.hypot(clamp(front.x, x, x + w) - front.x, s.y - front.y) < focus.pixels + 4;
      const on = mine && !hidden && t.group.visible && s.front && s.x < width && x > (overview || tall() ? 0 : width * 0.45) && y > top && y < height - rem * 6.25 && !taken.some((o) => x < o.x + o.w && o.x < x + w && Math.abs(o.y - y) < rem * 1.05);
      if (on) taken.push({ x, y, w });
      put(t.label, x, y, on);
    }
    for (const { mesh, of, label: e, wide } of companions) {
      mesh.getWorldPosition(spot);
      const s = onScreen(spot, other), j = onScreen(of.group.position, other), x = s.x + 9, y = s.y - line;
      const behind = camera.position.distanceTo(spot) > camera.position.distanceTo(of.group.position) && Math.hypot(s.x - j.x, s.y - j.y) < of.pixels;
      put(e, x, y, !overview && focus === of && !flight && !behind && s.front && x + wide < width && x > (tall() ? 0 : width * 0.45) && y > top && y < height * (tall() ? 0.56 : 0.85));
    }
    for (const t of things.values()) t.marks.forEach(({ at, label: e }, i) => {
      // the first right away, the others when you come closer
      if (overview || t !== focus || flight || eye.far > nearby(t) * (i ? 0.82 : 1.15)) return put(e, 0, 0, false);
      spot.copy(at).applyQuaternion(t.ball.quaternion);
      const facing = spot.dot(other.copy(camera.position).sub(t.group.position).normalize()) > 0.36, s = onScreen(spot.multiplyScalar(t.size * 1.002).add(t.group.position), other), w = e.offsetWidth, left = s.x + w > width - 6;
      e.classList.toggle('left', left);
      put(e, left ? s.x - w : s.x, s.y - line, facing && s.x > (left ? w + 6 : 6) && s.x < width - 6 && s.y > top && s.y < height * (!tall() ? 0.86 : near ? 0.74 : 0.52));
    });
  }

  /** A small portrait of each, for the row at the bottom. */
  function portraits() {
    const size = 144, target = new THREE.WebGLRenderTarget(size, size, { samples: 4 }), lens = new THREE.PerspectiveCamera(20, 1, 0.01, 300), dots = new Uint8Array(size * size * 4), hidden = [...backdrop, ...lines], pictures = {} as Record<Id, string>;
    for (const h of hidden) h.visible = false;
    for (const t of things.values()) {
      for (const o of things.values()) o.group.visible = o === t;
      const p = t.group.position, sunny = t.id === 'Sun' ? new V3(0, 0, 1) : p.clone().negate().normalize(), side = new V3().crossVectors(new V3(0, 1, 0), sunny).normalize();
      lens.position.copy(p).addScaledVector(sunny.multiplyScalar(0.8).add(side.multiplyScalar(0.55)).add(new V3(0, t.rings ? 0.42 : 0.15, 0)).normalize(), t.size * (t.rings ? 13.2 : 7.4));
      lens.lookAt(p);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.render(scene, lens);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, dots);
      const c = Object.assign(document.createElement('canvas'), { width: size, height: size }), image = new ImageData(size, size);
      for (let y = 0; y < size; y++) image.data.set(dots.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
      c.getContext('2d')!.putImageData(image, 0, 0);
      pictures[t.id] = c.toDataURL();
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(0, 1);
    for (const h of hidden) h.visible = true;
    target.dispose();
    return pictures;
  }

  // ---------------------------------------------------------------- start and stop
  try {
    sky();
    await Promise.all(BODIES.map(make));
    signal.throwIfAborted();
    ready(portraits());
  } catch (error) { release(); throw error; }
  measure();
  Object.assign(eye, { far: home() * (calm ? 1 : 1.25), high: tall() ? 0.95 : 0.5 });
  fly(start, 4.2);

  const watch = new ResizeObserver(measure);
  watch.observe(canvas);
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', drag);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', wheel, { passive: false });

  let frame = 0, last = performance.now(), drawn = last, count = 0, spent = 0;
  /** When the ship comes by: hardly ever. */
  let visit = !calm && Math.random() < 1 / 15 ? last + 15_000 + Math.random() * 40_000 : Infinity;
  function loop(ms: number) {
    frame = requestAnimationFrame(loop);
    const gap = ms - last, busy = !!flight || ship.busy() || ms - touched < 2500;
    last = ms;
    // nobody is moving anything: half the pictures are enough, and the tablet stays cool
    if (!busy && ms - drawn < 30) return;
    // a screen that cannot keep up gets a slightly coarser picture instead of a stuttering one
    if (busy && gap < 250) {
      spent += gap;
      if (++count === 24) {
        if (spent / count > 23 && ratio > COARSE) { ratio = Math.max(COARSE, ratio * 0.8); measure(); }
        count = spent = 0;
      }
    }
    const dt = clamp((ms - drawn) / 1000, 0, 0.05);
    drawn = ms;
    if (ms > visit) { visit = Infinity; if (focus !== guest) ship.launch(camera, eye.far); }
    move(dt);
    draw(ms / 1000);
  }
  frame = requestAnimationFrame(loop);

  return {
    fly: (id) => { touched = performance.now(); fly(id); },
    salute: () => { touched = performance.now(); fly('Ship'); },
    stop() {
      cancelAnimationFrame(frame);
      watch.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', drag);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
      release();
    }
  };
}
