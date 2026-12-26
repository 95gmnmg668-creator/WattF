import { GeoVector, HelioVector, JupiterMoons, MakeTime, RotateVector, Rotation_EQD_EQJ, Rotation_EQJ_ECL, RotationAxis, Body, Vector } from 'astronomy-engine';
import { followed, usable, type Followed, type Orbit } from '../../../shared/station.ts';
import type { Place } from '../../../shared/places.ts';
import * as THREE from 'three';
import { angle, clear, from } from './angles.ts';
import { backdropOf } from './backdrop.ts';
import { alone, beside } from './berths.ts';
import { BODIES, type Id, type Info, type Spot } from './bodies.ts';
import { CLOSEST_AT as PATH_CLOSEST, liveAt, loopOf, type Live, type Loop } from './artemis.ts';
import { craftOf, type Craft, type CraftId } from './craft.ts';
import { FAR, largeOf } from './far.ts';
import { handsOn } from './hands.ts';
import { parked, turned } from './hangar.ts';
import { pictureOf } from './house.ts';
import { album, plain } from './maps.ts';
import { placeNames, put } from './names.ts';
import { momentumOf } from './momentum.ts';
import { glide, overhead } from './overhead.ts';
import { corona, glow, pebble, planet, RING, rings, starDots, sun } from './shaders.ts';
import type { Companion, Focus, Thing, View } from './things.ts';
import { COURSES, fromSun } from './voyager.ts';

const V3 = THREE.Vector3, RAD = Math.PI / 180, KM = 149_597_870.7, DAY = 86_400_000, FOV = 50, TAN = Math.tan((FOV / 2) * RAD);
/** Sharpest and coarsest picture, in dots per pixel. */
const SHARP = 2, COARSE = 0.75;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
/** From 0 to 1 and gently to rest, but already moving at `speed` when it starts. */
const rolling = (t: number, speed: number) => t * (1 - t) ** 2 * speed + t * t * (3 - 2 * t);

/** A look at why something happens: the earth, and behind it what stands in one line. */
interface Stage { /** Where you stood at first, how you looked, and where the earth was. */ eyes: THREE.Vector3; start: Pick<View, 'turn' | 'high'>; under: THREE.Vector3; bodies: Id[]; line: THREE.LineSegments | null; far: number }
interface Flight { t: number; lasts: number; from: View & { aim: THREE.Vector3 }; to: View; aim: THREE.Vector3; arc: number; /** Follows on from another movement, so it starts and ends more gently. */ soft?: boolean; /** Everything appears out of nothing on the way. */ grows?: boolean; rolls?: number; /** Planets on their way back to their own place. */ back?: { of: Thing; from: THREE.Vector3; to?: THREE.Vector3 }[]; /** Where the earth goes meanwhile, and what comes next. */ away?: THREE.Vector3; then?: () => void; /** Home to the house: faster and faster towards the earth, and into its air. */ dives?: boolean }

/** How sharp the picture could be on this screen the last time. */
let known = SHARP;
/** When it may try to become sharper again, and how long it waits after that went wrong. */
let again = 0, patience = 30_000;

export interface SpaceOptions {
  canvas: HTMLCanvasElement;
  /** Where the names are put. */
  names: HTMLElement;
  date: number;
  /** The landscape with the house on the Nu screen, and where it stands there. */
  land: { drawing: Element | null | undefined; drawn: () => DOMRect | undefined };
  /** What you came for: this is in the middle of the sky at the start. With two of them, or with a full moon, the flight shows how they stand in line. */
  about: Id[];
  /** The full moon, or two that seem to stand next to each other. */
  lined: boolean;
  /** The system has taken the graphics chip away. Nothing can be drawn here any more. */
  lost: () => void;
  progress: (part: number) => void;
  ready: () => void;
  /** Where the flight goes, null for the whole solar system. */
  focus: (id: Spot | null) => void;
  /** So close that words would stand in the way. */
  close: (close: boolean) => void;
  /** The numbers during the ride with Artemis II, null when it is over. */
  live: (live: Live | null) => void;
  /** What is chosen in the sky: a planet or a constellation. */
  chosen: (what: string | null) => void;
}
export interface Space { /** Chooses something in the sky. */ choose: (what: string | null) => void; /** At a Voyager: looks back at where it came from. */ back: () => void; /** Rides along with Artemis II, or stops doing so. */ ride: () => void; /** The orbit of the space station, once it is known. */ follow: (orbit: Orbit, place: Place) => void; /** Whether the card with the words is down, so that the picture may have its room. */ tuck: (low: boolean) => void; /** Goes back to the house, to close. Tells when you stand still there. */ home: (arrived: () => void) => void; fly: (id: Spot | null) => void; stop: () => void }

const toScene = Rotation_EQJ_ECL();
/** From directions in the sky to the drawing: the orbit of the earth lies flat. */
const fromVector = (v: Vector) => { const e = RotateVector(toScene, v); return new V3(e.x, e.z, -e.y); };

/** In kilometres from the earth, and for the earth itself from the sun. */
export function distancesAt(date: number): Record<Id, number> {
  const at = new Date(date);
  return Object.fromEntries(BODIES.map(({ id }) => { const v = id === 'Earth' ? HelioVector(Body.Earth, at) : GeoVector(id as Body, at, true); return [id, Math.hypot(v.x, v.y, v.z) * KM]; })) as Record<Id, number>;
}

/** Draws the solar system of that moment on a canvas. Throws when the screen has no 3D. */
export async function openSpace({ canvas, names, date, land: { drawing, drawn: standing }, about, lined, lost, progress, ready, focus: tell, close: tellClose, live: tellLive, chosen: tellChosen }: SpaceOptions, signal: AbortSignal): Promise<Space> {
  const now = new Date(date), time = MakeTime(now), toEquinox = Rotation_EQD_EQJ(time), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fromDegrees = (ra: number, dec: number) => fromVector(new Vector(Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD), time));
  /** The direction is right, the distance is squeezed: otherwise there is only emptiness to see. */
  const placeOf = (id: Id, at: Date) => { const v = fromVector(HelioVector(id as Body, at)), r = v.length(); return v.multiplyScalar((9 * r ** 0.45) / r); };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  canvas.addEventListener('webglcontextlost', lost);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 2000), pictures = album(renderer, signal), sphere = new THREE.SphereGeometry(1, 96, 64);
  const orbits: THREE.LineBasicMaterial[] = [], lines: THREE.Line[] = [], companions: Companion[] = [], things = new Map<Id, Thing>(), backdrop: THREE.Object3D[] = [], targets: THREE.WebGLRenderTarget[] = [];
  const thing = (id: Id) => things.get(id)!, halo = corona();

  function release() {
    canvas.removeEventListener('webglcontextlost', lost);
    pictures.release();
    scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) { (o.geometry as THREE.BufferGeometry).dispose(); for (const m of [o.material].flat() as THREE.Material[]) m.dispose(); } });
    for (const t of targets) t.dispose();
    renderer.dispose();
    // otherwise the browser keeps it until it cleans up by itself, and after sixteen visits it takes one away
    renderer.forceContextLoss();
    names.replaceChildren();
  }

  // ---------------------------------------------------------------- what there is to see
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

  /** A planet in its place. At first in one plain colour: the sky above you, with which it starts, only needs the moon. */
  function make(info: Info) {
    const { id, size, air, year, tint } = info, earth = id === 'Earth', saturn = id === 'Saturn', none = () => plain(0, 0, 0, 0);
    const map = plain(...tint), relief = info.relief ? plain(128, 128, 255) : null, water = earth ? none() : null, clouds = earth ? none() : null, lights = earth ? none() : null, ring = saturn ? none() : null;
    for (const t of [map, relief, water, clouds, lights, ring]) if (t) pictures.keep(t);
    const group = new THREE.Group();
    if (id === 'Moon') group.position.copy(placeOf('Earth', now)).addScaledVector(fromVector(GeoVector(Body.Moon, now, true)).normalize(), 1.75);
    else if (year) { group.position.copy(placeOf(id, now)); orbit(id, year); }
    const ball = new THREE.Mesh(sphere), pole = turn(ball, id), centre = group.position.clone(), look = id === 'Sun' ? sun(map) : planet({ map, relief, water, clouds, lights, ring }, air, info.wind, size, pole, centre);
    ball.material = look;
    ball.scale.set(size, size * (1 - (info.flat ?? 0)), size);
    group.add(ball);
    const made: Thing = { ...info, group, ball, look, pole, home: group.position.clone(), scale: 1, pixels: 0, label: label('', info.name), wide: 0, marks: (info.places ?? []).map(([name, more, lat, lon]) => ({ at: new V3(Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.sin(lat * RAD) * (1 - (info.flat ?? 0)), -Math.cos(lat * RAD) * Math.sin(lon * RAD)), label: label('place', name, more) })) };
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
  /** Its real pictures. `once` for what you see right away; the others come in one by one while you look around. */
  async function dress({ id, relief }: Info, once: boolean) {
    const key = id.toLowerCase(), { look, rings } = thing(id), wear = async (uniform: string, name: string, ring = false) => {
      const t = await pictures.map(name, { once, round: !ring });
      if (t) for (const u of [look.uniforms, rings?.uniforms]) if (u?.[uniform]) { const was = u[uniform].value as THREE.Texture | null; u[uniform].value = t; if (uniform === 'relief' && u.sharpRelief?.value === was) u.sharpRelief!.value = t; if (was) pictures.drop(was); }
    };
    await Promise.all([wear('map', `${key}.webp`), relief && wear('relief', `${key}-relief.jpg`), ...(id === 'Earth' ? [wear('water', 'earth-water.webp'), wear('clouds', 'earth-clouds.webp'), wear('lights', 'earth-night.webp')] : []), id === 'Saturn' && wear('ring', 'rings.png', true)]);
  }

  // ---------------------------------------------------------------- looking and moving
  /** What the camera turns around, at which angle and from how far. `wish` runs ahead of it. */
  const eye = { aim: new V3(), turn: -0.5, high: 0.3, far: 90 }, wish: View = { turn: -0.5, high: 0.3, far: 90 };
  let focus: Focus, overview = true, flight: Flight | null = null, width = 1, height = 1, rem = 16, ratio = Math.min(devicePixelRatio, known), shift = 0, tucked = false, free = 0, speed = 0, touched = 0, near = false;
  const dotLook = starDots(ratio), row: Focus = { id: 'Line', group: new THREE.Group(), size: 0.38, pixels: 1, marks: [] };
  /** The two Voyagers are much further than the planets, one above and one below the plane in which those go around. The lines show how they went on after their last planet. */
  const travellers = (['Voyager1', 'Voyager2'] as const).map((id) => {
    const course = fromDegrees(COURSES[id].ra, COURSES[id].dec).normalize(), along = (r: number) => course.clone().multiplyScalar(9 * r ** 0.45), first = id === 'Voyager1' ? 9.5 : 30, last = fromSun(id, date), points = Array.from({ length: 65 }, (_, i) => along(first + (last - first) * (i / 64) ** 2)), tint = new Float32Array(points.length * 3);
    for (let i = 0; i < points.length; i++) tint.fill(0.4 * (i / 64) ** 2, i * 3, i * 3 + 3);
    const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points).setAttribute('color', new THREE.BufferAttribute(tint, 3)), material);
    orbits.push(material);
    lines.push(line);
    scene.add(line);
    return { id, at: along(last), sign: label('place', craftOf(id)!.name) };
  });
  /** Whether you point at one of them in the whole. */
  const traveller = (x: number, y: number, room: number) => overview ? travellers.find(({ at }) => { const s = onScreen(at); return s.front && Math.hypot(s.x - x, s.y - y) < room; })?.id : undefined;

  /** A spacecraft where it is, next to its planet or on its own, and from where it looks best. */
  interface Berth { focus: Focus; by: Thing | null; craft: ReturnType<typeof parked>; view: Omit<View, 'far'> }
  const berths = new Map<CraftId, Berth>();
  function berth(info: Craft): Berth {
    const known = berths.get(info.id);
    if (known) return known;
    const by = info.at ? thing(info.at) : null, { at, look, stands } = info.id === 'Artemis' ? startLoop() : info.id === 'ISS' && rail ? aboard() : by ? beside(by, info) : alone(travellers.find((t) => t.id === info.id)!.at, thing('Earth').home);
    const craft = parked(scene, info, at, stands), made: Berth = { focus: { id: info.id, group: craft.group, size: info.size * 0.54 * (info.room ?? 1), pixels: 1, marks: [] }, by, craft, view: from(look) };
    berths.set(info.id, made);
    return made;
  }
  /** The space station where it really is, as long as its orbit is known. */
  let rail: { way: Followed; place: Place; up: THREE.Vector3; asked: number } | null = null;
  const opened = performance.now(), moment = () => date + performance.now() - opened, turnedWith = new THREE.Quaternion(), upNow = new V3(0, 1, 0), NORTH = new V3(0, 1, 0);
  /** A direction along the axes of the sky of that day, in the drawing. */
  const ofDay = ({ x, y, z }: { x: number; y: number; z: number }) => fromVector(RotateVector(toEquinox, new Vector(x, y, z, time))).normalize();
  function aboard() {
    const { home, size } = thing('Earth'), where = rail!.way.at(moment())!, up = ofDay(where.at), along = ofDay(where.to), sun = home.clone().negate().normalize(), away = craftOf('ISS')!.away!;
    // you look towards the side where the sun shines on the earth, a bit across the way it goes
    const lit = sun.clone().addScaledVector(up, -sun.dot(up)), ahead = lit.normalize().multiplyScalar(0.8).addScaledVector(along, lit.dot(along) < 0 ? -0.6 : 0.6), down = Math.acos(1 / away) - 0.17;
    ahead.addScaledVector(up, -ahead.dot(up)).normalize();
    const look = ahead.multiplyScalar(Math.cos(down)).addScaledVector(up, -Math.sin(down)), right = new V3().crossVectors(look, up).normalize();
    rail!.up.copy(up);
    return { at: home.clone().addScaledVector(up, size * away), look, stands: turned([0, 1, 0], up, [0, 0, 1], right.multiplyScalar(0.85).addScaledVector(look, 0.5)) };
  }
  /** It goes on around the earth while you look, and you go along with it. */
  function rolls() {
    const b = berths.get('ISS'), where = rail && b && focus === b.focus ? rail.way.at(moment()) : null;
    if (!rail || !b || !where) return;
    const { home, size } = thing('Earth'), up = ofDay(where.at), q = turnedWith.setFromUnitVectors(rail.up, up);
    rail.up.copy(up);
    b.craft.group.position.copy(home).addScaledVector(up, size * craftOf('ISS')!.away!);
    b.craft.group.quaternion.premultiply(q);
    b.craft.sunlit(where.lit);
    if (!flight) eye.aim.copy(b.craft.group.position);
    for (const v of flight ? [flight.to] : [eye, wish]) {
      const c = Math.cos(v.high), to = from(new V3(-Math.sin(v.turn) * c, -Math.sin(v.high), -Math.cos(v.turn) * c).applyQuaternion(q));
      v.turn += Math.atan2(Math.sin(to.turn - v.turn), Math.cos(to.turn - v.turn));
      v.high = to.high;
    }
  }
  /** Down is where the earth is, also on the southern half. Everywhere else north is up. */
  function upright(dt: number) {
    const at = !!rail && focus.id === 'ISS' && !aloft;
    if (!at && upNow.y === 1) return camera.up.copy(NORTH);
    upNow.lerp(at ? rail!.up : NORTH, 1 - Math.exp(-dt * 1.8)).normalize();
    if (!at && upNow.y > 0.99999) upNow.copy(NORTH);
    camera.up.copy(upNow);
    // looking straight down there is no up, and then it stays as it was
    if (at) camera.up.addScaledVector(new V3(0, 1, 0).applyQuaternion(camera.quaternion), 0.25);
  }
  /** Over your own town, in the dark, while the sun still shines on it. */
  function passes() {
    if (!rail || performance.now() - rail.asked < 500) return;
    rail.asked = performance.now();
    const ms = moment(), seen = rail.way.seen(rail.place, ms);
    above.station(seen && above.towards(seen.azimuth * RAD, seen.altitude * RAD));
  }

  /** Artemis II: the path around the moon, which stands somewhere else for it, and how much of it has been flown. */
  let trip: { loop: Loop; rest: number; way: THREE.Line; done: THREE.Line; shown: number } | null = null;
  /** The ride along that path. `turn`, `high` and `far` are what your finger adds to it. */
  let ride: { t: number; turn: number; high: number; far: number; said: number } | null = null;
  const RIDE = 42, STEPS = 1200, closest = PATH_CLOSEST;
  function startLoop() {
    const { home: earth, size } = thing('Earth'), loop = loopOf(earth, { earth: size, moon: thing('Moon').size }, fromVector), points = Array.from({ length: STEPS + 1 }, (_, i) => loop.place((i / STEPS) * loop.last)), g = new THREE.BufferGeometry().setFromPoints(points);
    const strand = (color: number, g: THREE.BufferGeometry) => { const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); l.visible = false; scene.add(l); return l; }, way = strand(0x5f7fa8, g), done = strand(0xcfe2ff, g.clone());
    // you find it on the way there, with the lit side of the moon ahead
    let rest = 0;
    while (loop.place(rest).distanceTo(loop.moon) > thing('Moon').size * 4.6) rest += 0.1;
    trip = { loop, rest, way, done, shown: 0 };
    const at = loop.place(rest), look = lookAlong(at, loop.moon);
    return { at, look, stands: turned([0, 1, 0], loop.sun.clone().negate(), [0, 0, 1], new V3(0.35, 1, 0.2)) };
  }
  /** With what is ahead a little beside and above it in the picture. */
  function lookAlong(at: THREE.Vector3, ahead: THREE.Vector3) {
    const { turn, high } = from(ahead.clone().sub(at).normalize()), a = turn + (tall() ? 0.09 : 0.2), h = high + (tall() ? 0.2 : 0.16);
    return new V3(-Math.sin(a) * Math.cos(h), -Math.sin(h), -Math.cos(a) * Math.cos(h));
  }
  /** The part of the path that has been flown is brighter. */
  function trace(dt: number) {
    if (!trip) return;
    const on = focus.id === 'Artemis' && !aloft;
    trip.shown += ((on ? 1 : 0) - trip.shown) * (1 - Math.exp(-dt * (on ? 1.6 : 5)));
    for (const [l, much] of [[trip.way, 0.75], [trip.done, 0.7]] as const) { (l.material as THREE.LineBasicMaterial).opacity = trip.shown * much; l.visible = trip.shown > 0.01 && !aloft; }
  }
  /** Puts Orion somewhere on its path. */
  function orionAt(i: number) {
    const { loop, done } = trip!;
    loop.place(i, berths.get('Artemis')!.craft.group.position);
    done.geometry.setDrawRange(0, Math.max(1, Math.round((i / loop.last) * STEPS)));
  }
  function endRide() {
    if (!ride) return;
    ride = null;
    tellLive(null);
  }
  /** Ride along with it: from the first laps around the earth, around the moon and home. */
  function rideAlong() {
    if (focus.id !== 'Artemis' || flight || dusk?.then) return;
    const start = !ride, there = () => {
      endRide();
      if (focus.id !== 'Artemis') return;
      const at = start ? 0 : trip!.rest, spotNow = berths.get('Artemis')!.craft.group.position;
      orionAt(at);
      Object.assign(eye, from(lookAlong(spotNow, trip!.loop.moon)), { far: nearby(focus) });
      eye.aim.copy(spotNow);
      Object.assign(wish, { turn: eye.turn, high: eye.high, far: eye.far });
      speed = 0;
      if (start) { ride = { t: 0, turn: 0, high: 0, far: 1, said: -1 }; tellLive(liveAt(0)); }
    };
    if (calm) there(); else dusk = { t: 0, then: there };
  }
  function rideOn(dt: number) {
    const r = ride!, { loop } = trip!, orion = berths.get('Artemis')!.craft.group.position, u = Math.min(1, r.t / RIDE), i = loop.when(u + (Math.sin(2 * Math.PI * u) / (2 * Math.PI)) * -0.12), live = liveAt(i);
    r.t += dt;
    // your finger turns and zooms on top of it
    r.turn += wish.turn - eye.turn;
    r.high = clamp(r.high + wish.high - eye.high, -1.2, 1.2);
    r.far = clamp((r.far * wish.far) / eye.far, 0.5, 2.6);
    orionAt(i);
    // you look at the moon until you are around it, and then home
    const passed = smooth(0.15, 0.55, i < closest ? 0 : orion.distanceTo(loop.moon) / (thing('Earth').size * 10)), ahead = loop.moon.clone().sub(orion).normalize().lerp(thing('Earth').home.clone().sub(orion).normalize(), passed).normalize().add(orion);
    const to = from(lookAlong(orion, ahead)), k = 1 - Math.exp(-dt * 2.4), wide = nearby(focus) * 1.25;
    eye.aim.copy(orion);
    eye.turn += Math.atan2(Math.sin(to.turn + r.turn - eye.turn), Math.cos(to.turn + r.turn - eye.turn)) * k;
    eye.high += (clamp(to.high + r.high, -1.45, 1.45) - eye.high) * k;
    eye.far *= ((wide * r.far) / eye.far) ** k;
    Object.assign(wish, { turn: eye.turn, high: eye.high, far: eye.far });
    speed = 0;
    if (r.t - r.said > 0.2 || r.said < 0) { r.said = r.t; tellLive(live); }
    if (r.t > RIDE + 4) rideAlong();
  }
  /** The spacecraft you are at. */
  const here = () => berths.get(focus.id as CraftId);
  /** The planet behind what you are looking at. */
  const behindIt = () => here()?.by;
  let hands: ReturnType<typeof handsOn> | null = null;
  let stage: Stage | null = null, aloft = false, single = false, veil = 1;
  const tall = () => width < height, home = () => (tall() ? 27.5 / (TAN * (width / height)) : (27 / TAN) * 0.78);
  const least = (t: Focus) => berths.has(t.id as CraftId) ? t.size * 1.2 : t.size * 1.9;
  const nearby = (t: Focus) => t === row ? stage?.far ?? 5 : t.rings ? (2.5 * t.size) / (TAN * Math.min(0.62, width / height)) : t.size * (t.near ?? 4.4) * (tall() ? 1.18 / Math.min(1, (width / height) * 1.9) : 1);

  /** The house stands exactly where it is on the Nu screen. */
  function settle() {
    const r = standing(), c = canvas.getBoundingClientRect(), kept = shift;
    if (!r?.width) return;
    above.settle(r, () => { shift = 0; slide(); }, (x, y) => new V3(((x - c.left) / width) * 2 - 1, 1 - ((y - c.top) / height) * 2, 0.5));
    shift = kept;
  }
  /** How low the horizon is drawn on the Nu screen, from the middle of the picture. */
  function lowness() {
    const r = standing(), c = canvas.getBoundingClientRect();
    return r?.width ? (((r.top - c.top + (640 * r.width) / 540) + (tall() ? 0 : height * 0.05)) * 2) / height - 1 : 0.5;
  }
  /** Fewer dots for a screen that cannot keep up. Remembered, so that the next visit starts right. */
  function sharpness(to: number) {
    ratio = known = to;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    dotLook.uniforms.ratio!.value = ratio;
  }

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
    above.measure();
    settle();
  }

  /** Another place for a while. The light on it and its rings move along. */
  function place(t: Thing, to: THREE.Vector3) {
    t.group.position.copy(to);
    for (const l of [t.look, t.rings]) (l?.uniforms.centre?.value as THREE.Vector3 | undefined)?.copy(to);
  }
  function unstage() {
    if (stage?.line) { scene.remove(stage.line); stage.line.geometry.dispose(); (stage.line.material as THREE.Material).dispose(); }
    stage = null;
  }

  /** Leaves the ground: first your eyes go to it, then the air sinks away, and then you are there. */
  function rise(id: Spot) {
    const line = id === 'Line' && lined, t = thing(line || id === 'Line' || id === 'Sky' || craftOf(id) ? about[0]! : id as Id);
    // you stand on the earth itself, so for that one you just go straight on
    const size = above.size, d = t.id === 'Earth' ? above.facing() : above.drawnAt(t.id, size);
    tellChosen(null);
    above.choose(null, tall());
    above.leave(d, FOV, size, calm ? 0.01 : 2.1, (speed) => {
      aloft = false;
      above.hide(true);
      camera.fov = FOV;
      momentum.carry();
      if (line) return lineUp(d);
      Object.assign(eye, from(d), { far: t.id === 'Moon' ? t.size / Math.tan(size * RAD) : t.size * 90 });
      eye.aim.copy(t.home);
      focus = t;
      single = true;
      fly(t.id, 2.6);
      flight!.soft = true;
      // you are coming closer already, so it goes on at that speed instead of starting again from a standstill
      flight!.rolls = clamp((speed * flight!.lasts) / Math.log(flight!.from.far / flight!.to.far), 0, 2.5);
    });
  }

  /** Back to the ground, from wherever you are. */
  function land(lasts: number) {
    endRide();
    restore();
    unstage();
    pictures.blur();
    flight = null;
    aloft = true;
    overview = false;
    above.choose(about[0]!, tall());
    above.enter(calm ? 0 : lasts, tall());
    tell('Sky');
    tellChosen(about[0]!);
  }
  const restore = () => { for (const t of things.values()) place(t, t.home); };

  /** You look from the earth at first, exactly as you did from the ground, and then you move aside and see how far they are apart. */
  function lineUp(d: THREE.Vector3) {
    unstage();
    const earth = thing('Earth').home, moon = about.includes('Moon'), others = about.filter((id) => id !== 'Moon'), real = distancesAt(date), pair = others.length > 0;
    // you start a little behind the earth, where the moon looks just as large as it did from the ground
    const eyes = (moon ? thing('Moon').home.clone() : earth.clone()).addScaledVector(d, moon ? -thing('Moon').size / Math.sin(above.size * RAD) : -2);
    others.sort((a, b) => real[a] - real[b]).forEach((id, i) => place(thing(id), above.drawnAt(id, above.size).multiplyScalar(moon || i ? 30 : 9).add(eyes)));
    const ends = pair ? about.flatMap((id) => { const p = thing(id).group.position, v = p.clone().sub(earth), l = v.length(); v.divideScalar(l); return [earth.clone().addScaledVector(v, 0.48), earth.clone().addScaledVector(v, l - thing(id).size * 1.35)]; }) : [];
    const line = pair ? new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ends), new THREE.LineBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0, depthWrite: false })) : null;
    if (line) scene.add(line);
    const start = from(d), right = new V3().crossVectors(d, new V3(0, 1, 0)).normalize(), under = eyes.clone().addScaledVector(new V3().crossVectors(right, d), -1.25).addScaledVector(d, 0.15);
    stage = { eyes, start, under, bodies: ['Earth', ...about], line, far: pair ? (tall() ? 5.6 : 4.6) * (moon ? 1 : 1.5) : tall() ? 5.6 : 3.5 };
    const first = thing(about[0]!).group.position, aside = pair ? (tall() ? 0.08 : 0.3) : 1.15;
    row.group.position.copy(earth).addScaledVector(d, pair ? (moon ? 1.6 : 3) : tall() ? 0.85 : 0.68);
    // on a tall screen the far one stands above the others, so everything moves down a little
    if (pair && tall()) row.group.position.y += stage.far * 0.1;
    // the earth that sank away below you comes into view from there
    Object.assign(eye, start, { far: first.distanceTo(eyes) });
    eye.aim.copy(first);
    focus = row;
    overview = false;
    flight = { soft: true, t: 0, lasts: calm ? 0.01 : 3.8, from: { aim: first.clone(), ...start, far: eye.far }, to: { turn: start.turn + aside, high: start.high + (pair ? (tall() ? 0.155 : 0.2) : 0.12), far: stage.far }, aim: row.group.position, arc: 0, back: [{ of: thing('Earth'), from: under }] };
    place(thing('Earth'), under);
    tell('Line');
  }

  /** The way back: the earth sinks below you again, and there is the sky as you saw it from the ground. */
  function goBack() {
    const { eyes, under, start } = stage!, first = thing(about[0]!).group.position;
    flight = { soft: true, t: 0, lasts: 2.6, from: { aim: eye.aim.clone(), turn: eye.turn, high: eye.high, far: eye.far }, to: { ...start, far: first.distanceTo(eyes) }, aim: first, arc: 0, away: under, then: () => { momentum.carry(); land(2.2); } };
    flight.to.turn = eye.turn + Math.atan2(Math.sin(start.turn - eye.turn), Math.cos(start.turn - eye.turn));
    tell('Sky');
  }

  /** From somewhere else the picture goes dark for a moment, instead of jumping. */
  let dusk: { t: number; then: (() => void) | null } | null = null;
  const curtain = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { dark: { value: 0 }, tint: { value: new V3() } }, transparent: true, depthTest: false, depthWrite: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform float dark;uniform vec3 tint;void main(){gl_FragColor=vec4(tint,dark);}' }));
  curtain.renderOrder = 10;
  curtain.frustumCulled = false;
  curtain.visible = false;
  scene.add(curtain);
  function draws(dt: number) {
    if (!dusk) return;
    dusk.t += dt;
    if (dusk.t > 0.4 && dusk.then) { dusk.then(); dusk.then = null; }
    const dark = dusk.t < 0.4 ? dusk.t / 0.4 : 1 - (dusk.t - 0.4) / 0.7;
    curtain.material.uniforms.dark!.value = smooth(0, 1, dark);
    curtain.visible = dark > 0;
    if (dark <= 0) dusk = null;
  }

  const DIVE = 2.4, FALL = 1.3;
  /** From anywhere in space straight back to the house: a dive to the earth, through its air, and there it stands. */
  function dive(arrived: () => void) {
    const earth = thing('Earth');
    endRide();
    const back = [...things.values()].map((t) => ({ of: t, from: t.group.position.clone() })).filter((b) => b.from.distanceTo(b.of.home) > 0.01), way = angle(earth, eye.turn, earth.home), far = earth.size * 1.3;
    restore();
    unstage();
    for (const b of back) place(b.of, b.from);
    pictures.blur();
    const sky = color('--sky', '#161a26');
    curtain.material.uniforms.tint!.value.set(sky.r, sky.g, sky.b);
    dusk = null;
    focus = earth;
    overview = behind = false;
    flight = {
      t: 0, lasts: DIVE / 0.82, dives: true, from: { aim: eye.aim.clone(), turn: eye.turn, high: eye.high, far: eye.far }, back, aim: earth.home,
      to: { turn: eye.turn + Math.atan2(Math.sin(way.turn - eye.turn), Math.cos(way.turn - eye.turn)), high: way.high, far }, arc: eye.far > 40 ? 0 : Math.log(Math.max(1, (eye.aim.distanceTo(earth.home) * 0.8) / Math.max(eye.far, far))),
      then: () => { flight = null; aloft = true; dusk = { t: 0.4, then: null }; above.arrive(FALL, arrived); }
    };
  }

  const asked = new Set<string>();
  /** The large pictures take a lot of memory, so only those of the last few you looked at stay. */
  const recent: string[] = [], KEPT = 3;
  /** Turns to something in the sky. Of what is far away the picture comes in meanwhile. */
  function seek(what: string | null) {
    above.choose(what, tall(), true, calm ? 0.01 : 1);
    tellChosen(what);
    if (what && FAR.some((f) => f.id === what)) {
      if (recent.includes(what)) recent.splice(recent.indexOf(what), 1);
      recent.push(what);
      while (recent.length > KEPT) for (const [name, t] of above.clear(recent.shift()!, recent)) {
        asked.delete(name);
        pictures.drop(t);
      }
    }
    for (const name of above.needs(what)) {
      if (asked.has(name)) continue;
      asked.add(name);
      // meanwhile you may have gone on to others
      pictures.bring(largeOf(name), { wanted: () => recent.some((r) => FAR.find((f) => f.id === r)?.layers.some((l) => l.map === name)) }).then((t) => {
        if (t) above.show(name, t); else asked.delete(name);
      }).catch(() => { asked.delete(name); });
    }
  }

  /** On the way between the sky and the planets nothing else can start. What you tap meanwhile comes right after it. */
  let later: { what: string | null; choose: boolean; aloft: boolean } | null = null;
  const between = () => !!dusk?.then || !!flight?.then || (aloft && above.busy());
  function catchUp() {
    if (!later || between()) return;
    const { what, choose, aloft: was } = later, known = things.has(what as Id);
    later = null;
    if (aloft && (choose || !was)) { if (what && (choose || known) && what !== 'Earth') seek(what); return; }
    if (choose && !known) return;
    if (!aloft && (what === null ? overview : what === focus.id)) return;
    fly(what as Spot | null);
  }

  function fly(id: Spot | null, lasts?: number) {
    if (dusk?.then || flight?.then) { later = { what: id, choose: false, aloft }; return; }
    if (id === 'Sky') {
      if (aloft) return;
      if (calm) land(0); else if (stage && focus === row && !flight) goBack(); else dusk = { t: 0, then: () => land(2.2) };
      return;
    }
    if (aloft) {
      above.interrupt();
      if (above.busy()) { later = { what: id, choose: false, aloft }; return; }
      if (id && !craftOf(id)) return rise(id);
      // to the whole: you rise straight on, and then it comes into view from afar
      const d = above.facing();
      tellChosen(null);
      above.choose(null, tall());
      return above.leave(d, FOV, above.size, calm ? 0.01 : 2.1, () => {
        aloft = false;
        above.hide(true);
        camera.fov = FOV;
        momentum.carry();
        Object.assign(eye, from(d), { far: home() * 3 });
        eye.aim.set(0, 0, 0);
        focus = thing('Sun');
        fly(id, 3.4);
        flight!.soft = flight!.grows = true;
        veil = 0;
      });
    }
    if (id === 'Line') return;
    const info = craftOf(id), goal = info && berth(info);
    if (goal?.focus === focus) return;
    endRide();
    void goal?.craft.fetch().then((skin) => {
      if (signal.aborted) return skin?.dispose();
      if (skin) { pictures.keep(skin); renderer.initTexture(skin); }
      renderer.compile(goal.craft.group, camera, scene);
    }).catch(console.error);
    // whatever stood in line goes back to its own place on the way
    const back: NonNullable<Flight['back']> = [...things.values()].map((t) => ({ of: t, from: t.group.position.clone() })).filter((b) => b.from.distanceTo(b.of.home) > 0.01);
    restore();
    unstage();
    // everything was still growing out of nothing
    const grows = !!flight?.grows && flight.t < 0.05;
    const t = goal ? goal.focus : thing((id ?? 'Sun') as Id), to: View = goal ? { ...goal.view, far: nearby(goal.focus) } : id ? { ...angle(thing(id as Id), eye.turn, thing('Earth').home), far: nearby(t) } : { turn: clear(eye.turn, (['Jupiter', 'Saturn', 'Uranus', 'Neptune'] as const).map((big) => thing(big).group.position)), high: tall() ? 0.95 : 0.5, far: home() }, aim = id ? t.group.position : new V3();
    to.turn = eye.turn + Math.atan2(Math.sin(to.turn - eye.turn), Math.cos(to.turn - eye.turn));
    // first a bit up on the way, so that you see where you are going
    const arc = !id || eye.far > 40 ? 0 : Math.log(Math.max(1, (eye.aim.distanceTo(aim) * 1.1) / Math.max(eye.far, to.far)));
    flight = { t: 0, lasts: calm ? 0.01 : lasts ?? (goal ? clamp(2.4 + arc * 0.5, 3, 4.4) : clamp(1.9 + arc * 0.5, 1.9, 3.4)), from: { aim: eye.aim.clone(), turn: eye.turn, high: eye.high, far: eye.far }, to, aim, arc, back, grows };
    if (goal && id === 'Artemis') {
      // the moon goes to where it stands in that story, and Orion waits on its way there
      orionAt(trip!.rest);
      const from = back.find((b) => b.of.id === 'Moon');
      if (from) from.to = trip!.loop.moon; else back.push({ of: thing('Moon'), from: thing('Moon').home.clone(), to: trip!.loop.moon });
    }
    for (const b of back) place(b.of, b.from);
    if (t !== focus && !(goal && pictures.sharpest() === goal.by)) pictures.blur();
    focus = t;
    behind = false;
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

  /** From behind a Voyager: small in the distance the sun, and everything that goes around it. */
  let behind = false;
  function lookBack() {
    const at = travellers.find((t) => t.id === focus.id)?.at;
    if (!at || flight) return;
    const turn = Math.atan2(-at.x, -at.z) - (tall() ? 3 : 2.74), high = Math.asin(at.y / at.length()) + (tall() ? 0.11 : -0.01);
    behind = true;
    flight = { soft: true, t: 0, lasts: calm ? 0.01 : 4.5, from: { aim: eye.aim.clone(), turn: eye.turn, high: eye.high, far: eye.far }, to: { turn: eye.turn + Math.atan2(Math.sin(turn - eye.turn), Math.cos(turn - eye.turn)), high, far: nearby(focus) }, aim: at, arc: 0 };
  }
  function zoom(factor: number, x: number, y: number) {
    touched = performance.now();
    if (flight) return;
    if (factor < 1 && overview) {
      const far = traveller(x, y, 60);
      if (far) return fly(far);
      const t = under(x, y, 70);
      // from here on you zoom in on this planet
      if (t && t.id !== 'Moon' && eye.far < home() * 0.93) return fly(t.id);
    }
    if (aloft) return above.zoom(factor);
    wish.far = clamp(wish.far * factor, focus === row ? 1.2 : least(focus), 190);
    if (focus === row) { if (wish.far > stage!.far * 3.4) fly(null); return; }
    const by = here()?.by;
    // out again: back to its planet
    if (by) { if (factor > 1 && wish.far > nearby(focus) * 3) fly(by.id); return; }
    if (!overview && factor > 1 && wish.far > Math.max(focus.size * 26, 7)) fly(null);
  }

  function drag(dx: number, dy: number) {
    if (!aloft && upNow.y < 1) {
      // the picture is tilted, so your finger is as well
      const [right, up] = [new V3(1, 0, 0), new V3(0, 1, 0)].map((v) => v.applyQuaternion(camera.quaternion)) as [THREE.Vector3, THREE.Vector3], roll = Math.atan2(right.y, up.y);
      [dx, dy] = [dx * Math.cos(roll) + dy * Math.sin(roll), dy * Math.cos(roll) - dx * Math.sin(roll)];
    }
    if (aloft) {
      above.interrupt();
      if (!above.busy()) { above.drag(dx, dy, height); if (above.away()) { above.choose(null, tall()); tellChosen(null); } }
    } else if (!flight) {
      wish.turn -= dx * 0.0062;
      speed = -dx * 0.0062;
      wish.high = clamp(wish.high + dy * 0.005, -1.45, 1.5);
    }
  }
  function tap(x: number, y: number) {
    if (aloft) {
      let what = above.under(x, y, onScreen);
      // during the first look up you can already tap what you see
      if (what) above.interrupt();
      if (above.busy()) { if (!what) return; what = null; }
      // the second tap on a light goes there
      if (what && what === above.chosen() && things.has(what as Id)) return fly(lined && about.includes(what as Id) ? 'Line' : what as Id);
      above.choose(what, tall(), false);
      return tellChosen(what);
    }
    const far = traveller(x, y, 34);
    if (far) return fly(far);
    const t = under(x, y, 34);
    if (t && (t !== focus || overview)) fly(t.id);
  }

  /** From one way of looking to the next without a jolt. */
  const momentum = momentumOf(camera);
  /** How fast it turns by itself when nobody touches it. Starts so slowly that you do not see it start. */
  let idle = 0;
  /** Close above a planet: turning all the way round would take you through it, so there it only sways. */
  const low = () => { const b = here(); return !!b?.by && b.focus.group.position.distanceTo(b.by.group.position) < b.by.size * 3; };

  function move(dt: number) {
    draws(dt);
    rolls();
    free += ((tucked ? 1 : 0) - free) * (1 - Math.exp(-dt * 5));
    if (!aloft) above.linger(dt);
    if (aloft) {
      passes();
      shift = above.room() ?? shift + ((above.chosen() || above.busy() ? 1 : 0) - shift) * (1 - Math.exp(-dt * 2.6));
      above.move(dt, ratio);
      if (aloft) {
        momentum.move(dt);
        slide();
        for (const b of backdrop) b.position.copy(camera.position);
        return;
      }
    }
    if (ride) {
      rideOn(dt);
    } else if (flight) {
      flight.t = Math.min(1, flight.t + dt / flight.lasts);
      const { from, to, aim, arc, t } = flight, go = flight.soft ? glide : ease, k = go(t), near = flight.rolls === undefined ? k : rolling(t, flight.rolls);
      // close by every step counts for more, so zooming goes in proportion
      const rush = flight.dives ? Math.min(1, t / 0.82) ** 1.7 : near;
      eye.far = Math.exp(Math.log(from.far) * (1 - rush) + Math.log(to.far) * rush + arc * Math.sin(Math.PI * k));
      if (flight.dives) { curtain.material.uniforms.dark!.value = smooth(0.66, 0.82, t); curtain.visible = t > 0.66; }
      // the target comes into view before you are there
      eye.aim.lerpVectors(from.aim, aim, go(Math.min(1, t * (to.far < from.far ? 1.35 : 1.1))));
      eye.turn = from.turn + (to.turn - from.turn) * k;
      eye.high = from.high + (to.high - from.high) * k;
      Object.assign(wish, { turn: eye.turn, high: eye.high, far: eye.far });
      for (const b of flight.back ?? []) place(b.of, spot.lerpVectors(b.from, b.to ?? b.of.home, k));
      if (flight.away) place(thing('Earth'), spot.lerpVectors(thing('Earth').home, flight.away, k));
      if (flight.then && t > 0.82) { flight.then(); return move(0); }
      idle = 0;
      if (t >= 1) { flight = null; const t = behindIt() ?? (things.has(focus.id as Id) ? thing(focus.id as Id) : null); if (!overview && t) void pictures.sharpen(t); }
    } else {
      if (!hands?.busy()) { wish.turn += speed; speed *= Math.exp(-dt * 3.5); }
      idle += ((!calm && performance.now() - touched > 2500 ? (overview ? 0.012 : focus === row || behind || low() ? 0.01 * Math.cos(performance.now() / 5000) : 0.022) : 0) - idle) * (1 - Math.exp(-dt * 0.9));
      wish.turn += dt * idle;
      const k = 1 - Math.exp(-dt * 11);
      eye.turn += (wish.turn - eye.turn) * k;
      eye.high += (wish.high - eye.high) * k;
      eye.far *= (wish.far / eye.far) ** k;
    }
    // the words stand below or next to the planet, so it moves over a little
    shift += ((overview || flight?.dives ? 0 : 1) - shift) * (1 - Math.exp(-dt * 2.6));
    const c = Math.cos(eye.high);
    camera.position.set(Math.sin(eye.turn) * c, Math.sin(eye.high), Math.cos(eye.turn) * c).multiplyScalar(eye.far).add(eye.aim);
    // and at a spacecraft never into a planet or its air, not on the way either, but around it
    if (here()) for (const t of things.values()) {
      const d = spot.copy(camera.position).sub(t.group.position), l = d.length() / t.size, wide = flight ? Math.sin(Math.PI * flight.t) : 0;
      if (l > 1.4 || l < 1e-6) continue;
      const least = Math.max(l, 1.1);
      camera.position.copy(t.group.position).addScaledVector(d, (least + (1.12 + 0.28 * (l / 1.4) ** 2 - least) * wide) / l);
    }
    upright(dt);
    camera.lookAt(eye.aim);
    momentum.move(dt);
    camera.near = Math.max(0.0005, eye.far * 0.02);
    slide();
    for (const b of backdrop) b.position.copy(camera.position);
    for (const b of berths.values()) b.craft.move(dt, b.focus === focus);
    trace(dt);
  }

  /** Up to where names may stand above the card. */
  const floor = () => height * (0.52 + 0.2 * free);
  function slide() {
    const aside = shift * (1 - 0.7 * free);
    if (tall()) camera.setViewOffset(width, height, 0, height * 0.2 * aside, width, height); else camera.setViewOffset(width, height, -width * 0.17 * aside, height * 0.05, width, height);
    camera.updateMatrixWorld();
  }

  function draw(seconds: number) {
    for (const o of lines) o.visible = !aloft;
    // your eyes get used to the dark outside, so there the stars are brighter than next to a sunlit planet
    const dark = aloft ? above.level() : 0;
    dotLook.uniforms.gain!.value = 1 + dark * 0.7;
    ((backdrop[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setScalar((1 + dark * 0.9) * (aloft ? above.haze() : 1 - 0.55 * (trip?.shown ?? 0)));
    if (aloft) {
      for (const t of things.values()) t.group.visible = false;
      for (const b of berths.values()) b.craft.group.visible = false;
      renderer.render(scene, camera);
      if (near) tellClose(near = false);
      for (const e of quiet) e.style.opacity = '0';
      return above.names(onScreen, put, { left: tall() ? 6 : above.chosen() ? width * 0.42 : 8, top: rem * 4.4, right: width - 6, bottom: tall() && above.chosen() ? floor() : height - rem * 5.6 }, rem);
    }
    veil += ((single || stage || focus.id === 'Artemis' ? 0 : 1) - veil) * 0.06;
    const next = behindIt();
    if (here()) focus.pixels = (focus.size * height) / (eye.far * TAN * 2);
    const perPixel = (TAN * 2) / height, faint = overview ? 1 : clamp((eye.far - 4) / 30, 0.12, 1), star = thing('Sun');
    for (const o of orbits) o.opacity = faint * veil;
    if (stage?.line) { const m = stage.line.material as THREE.LineBasicMaterial; m.opacity = 0.55 * (flight?.then ? 1 - smooth(0, 0.3, flight.t) : smooth(0.4, 0.85, flight ? flight.t : 1)); }
    if (single && !flight) single = false;
    for (const t of things.values()) {
      const real = t.size / (camera.position.distanceTo(t.group.position) * perPixel);
      // from very far a planet would disappear, so there it is drawn larger
      t.scale = t === focus && !overview && !flight ? Math.max(1, t.scale * 0.9) : Math.max(1, (t.least * (tall() ? 1 : 1.25)) / real);
      // seen from the ground it was a dot, and it grows into a planet while you move aside
      if (stage && t.id !== 'Earth' && t.id !== 'Moon' && t !== star && flight) t.scale = Math.max((tall() ? 3.5 : 4.5) / real, t.scale * (flight.then ? 1 - smooth(0.1, 0.8, flight.t) : smooth(0, 0.7, flight.t)));
      if (t.id === 'Moon') t.scale = focus.id === 'Earth' || focus.id === 'Moon' || next?.id === 'Earth' || next?.id === 'Moon' || stage?.bodies.includes('Moon') ? Math.min(t.scale, 2) : 0.0001;
      if (flight?.grows) t.scale *= Math.max(0.001, smooth(0, 0.35, flight.t));
      // so close to the earth the sun would fill half of the picture
      if (t === star && (focus.id === 'Artemis' || (focus.id === 'ISS' && rail)) && !flight) t.scale = 0.1;
      t.group.scale.setScalar(t.scale);
      t.pixels = real * t.scale;
      const u = t.look.uniforms;
      u.time!.value = seconds;
      if (u.near) u.near.value = (t === focus || t === next) && !overview ? smooth(110, 330, t.pixels) : 0;
      if (t.rings) t.rings.uniforms.near!.value = u.near!.value;
      if (u.night) u.night.value = clamp((t.scale - 1) * 0.3, 0, 0.42);
      for (const l of [u, t.rings?.uniforms]) if (l?.radius) l.radius.value = t.size * t.scale;
    }
    pictures.fade();
    halo.uniforms.time!.value = seconds;
    halo.uniforms.strength!.value = overview || focus === star ? 1 : 0.8;
    star.group.visible = !single || focus === star;
    const middle = onScreen(star.group.position);
    for (const t of things.values()) if (t !== star) {
      const s = onScreen(t.group.position);
      // right next to the sun a planet would only be a white spot, and another large one would draw attention away
      const lost = focus === star && !overview && Math.hypot(s.x - middle.x, s.y - middle.y) < star.pixels * 1.7, loud = t !== focus && t !== next && !overview && !flight && t.pixels > (here() ? rem * 0.7 : focus.pixels * 0.22);
      // in a line-up only those in it are to be seen
      t.group.visible = stage ? stage.bodies.includes(t.id) : focus.id === 'Artemis' && !flight ? t.id === 'Earth' || t.id === 'Moon' : single ? t === focus : !lost && !loud;
    }
    renderer.render(scene, camera);
    const isNear = !overview && !flight && eye.far < nearby(focus) * 0.72;
    if (isNear !== near) tellClose(near = isNear);
    placeNames({ things, companions, travellers }, { camera, onScreen, width, height, rem, tall: tall(), floor: floor(), focus, overview, flight, stage: !!stage, far: eye.far, near: nearby(focus) });
  }

  /** Names that have no place in the sky above the ground. */
  let quiet: HTMLElement[] = [];

  // ---------------------------------------------------------------- start and stop
  try {
    const { dome, dots, target } = backdropOf(renderer, camera, fromDegrees, dotLook);
    targets.push(target);
    backdrop.push(dome, dots);
    scene.add(dome, dots);
    BODIES.forEach(make);
    await dress(BODIES.find((b) => b.id === 'Moon')!, true);
    progress(0.7);
    signal.throwIfAborted();
  } catch (error) { release(); throw error; }
  quiet = [...things.values()].flatMap((t) => [t.label, ...t.marks.map((m) => m.label)]).concat(companions.map((c) => c.label), travellers.map((t) => t.sign));
  const moon = thing('Moon'), maps = moon.look.uniforms;
  const r0 = standing(), picture = await pictureOf(drawing, r0 ? (r0.width / 540) * ratio : 1);
  if (signal.aborted) { release(); signal.throwIfAborted(); }
  const look = getComputedStyle(canvas), color = (name: string, other: string) => new THREE.Color().setStyle(look.getPropertyValue(name).trim() || other, THREE.LinearSRGBColorSpace), hill = color('--sky', '#161a26').lerp(color('--hill', '#1b2132'), 0.7);
  const above = overhead({ scene, camera, land: { hill, field: color('--ground', '#0e1118'), picture }, now, fromVector, fromDegrees, label, moon: { map: maps.map!.value as THREE.Texture, relief: maps.relief!.value as THREE.Texture, turned: moon.ball.quaternion } });
  focus = thing(about[0]!);
  aloft = true;
  overview = false;
  width = canvas.clientWidth || 1;
  height = canvas.clientHeight || 1;
  above.choose(about[0]!, tall());
  above.begin(lowness(), tall(), calm ? 0 : 2.4, () => { touched = performance.now(); tellChosen(about[0]!); });
  measure();
  if (above.map) pictures.keep(above.map);
  // everything is made ready now, and shown once, so nothing has to be prepared halfway a movement
  renderer.compile(scene, camera);
  move(0);
  draw(performance.now() / 1000);
  ready();
  // what you came for first, and then what is behind the button to all of it
  void (async () => {
    // unpacking them takes time, so that waits until you have looked up
    for (let i = 0; i < 30 && aloft && above.busy() && !signal.aborted; i++) await new Promise((done) => setTimeout(done, 100));
    for (const b of [...BODIES].sort((x, y) => Number(about.includes(y.id)) - Number(about.includes(x.id)))) if (b.id !== 'Moon') { if (signal.aborted) return; try { await dress(b, false); } catch (error) { console.error(error); } }
  })();

  const watch = new ResizeObserver(measure);
  watch.observe(canvas);
  hands = handsOn(canvas, { touch: () => { touched = performance.now(); }, down: () => { speed = 0; }, drag, zoom, tap });

  let frame = 0, last = performance.now(), drawn = last, pace = 1 / 60, count = 0, spent = 0, smoothly = 0, raised = -Infinity;
  function loop(ms: number) {
    frame = requestAnimationFrame(loop);
    const gap = ms - last, busy = !!flight || !!ride || (aloft && above.busy()) || ms - touched < 2500;
    last = ms;
    // nobody is moving anything: half the pictures are enough, and the tablet stays cool
    if (!busy && ms - drawn < 30) return;
    // a screen that cannot keep up gets a slightly coarser picture instead of a stuttering one
    if (busy && gap < 250) {
      spent += gap;
      if (++count === 24) {
        const each = spent / count;
        smoothly = each < 19 ? smoothly + 1 : 0;
        if (each > 23 && ratio > COARSE) {
          // it had just become sharper, and that was too much: the next try comes later
          if (ms - raised < 20_000) patience = Math.min(patience * 2, 1_800_000);
          again = ms + patience;
          raised = -Infinity;
          sharpness(Math.max(COARSE, ratio * 0.8));
        }
        count = spent = 0;
      }
    }
    // it went smoothly for a while, so one step sharper again, while nobody notices
    if (!busy && smoothly > 5 && ms > again && ratio < Math.min(devicePixelRatio, SHARP)) {
      smoothly = 0;
      raised = ms;
      again = ms + patience;
      sharpness(Math.min(devicePixelRatio, SHARP, ratio * 1.25));
    }
    // a slow screen shows fewer pictures of a movement, but it does not take longer
    const dt = clamp((ms - drawn) / 1000, 0, 0.125);
    drawn = ms;
    // one late picture must not show as a jerk
    pace += (dt - pace) * (busy ? 0.25 : 1);
    move(pace);
    catchUp();
    draw(ms / 1000);
  }
  frame = requestAnimationFrame(loop);

  return {
    fly: (id) => { touched = performance.now(); fly(id); },
    choose: (what) => { touched = performance.now(); if (aloft) above.interrupt(); if (!aloft || above.busy()) { later = { what, choose: true, aloft }; return; } seek(what); },
    home: (arrived) => {
      later = null;
      if (calm) return arrived();
      // something on the Nu screen may have moved in the meantime
      settle();
      if (!aloft) return dive(arrived);
      tellChosen(null);
      above.home(shift, arrived);
    },
    tuck: (low) => { touched = performance.now(); tucked = low; },
    follow: (orbit, place) => {
      if (!usable(orbit, date)) return;
      rail = { way: followed(orbit), place, up: new V3(), asked: 0 };
      // if it was already drawn somewhere, it moves the next time you come
      const old = berths.get('ISS');
      if (old && focus !== old.focus) { scene.remove(old.craft.group); berths.delete('ISS'); } else if (old) rail = null;
    },
    ride: () => { touched = performance.now(); rideAlong(); },
    back: () => { touched = performance.now(); lookBack(); },
    stop() {
      cancelAnimationFrame(frame);
      watch.disconnect();
      hands?.stop();
      release();
    }
  };
}
