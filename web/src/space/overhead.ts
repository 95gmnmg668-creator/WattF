import { Body, Equator, Illumination, MakeTime, SearchRiseSet, RotateVector, Rotation_HOR_EQJ, Vector } from 'astronomy-engine';
import * as THREE from 'three';
import { HERE } from '../../../shared/heavens.ts';
import { SIGNS } from './constellations.ts';
import type { Id } from './bodies.ts';
import { FAR, type Far } from './far.ts';
import { houseOf } from './house.ts';
import { outside, photo, planet, starDots } from './shaders.ts';

const V3 = THREE.Vector3, RAD = Math.PI / 180, REACH = 100;
/** The real radius of the moon in the sky, and how large it is drawn: at its real size it would only be a dot. In degrees. */
const REAL = 0.26, DRAWN = 1.7;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), soft = (t: number) => t * t * (3 - 2 * t);
/** Picks up gently and takes long to come to rest, like turning your head. */
export const glide = (t: number) => soft(1 - (1 - t) ** 1.4);

/** What the naked eye can see, with its colour and how wide its light is drawn. */
const SEEN: [Id, string, number, number][] = [['Moon', 'Maan', 0xffffff, 0], ['Venus', 'Venus', 0xfff6e0, 19], ['Jupiter', 'Jupiter', 0xffeed2, 17], ['Mars', 'Mars', 0xffa26a, 14], ['Saturn', 'Saturnus', 0xffe2a8, 12], ['Mercury', 'Mercurius', 0xe8dccb, 10], ['Uranus', 'Uranus', 0xbfeaf0, 6], ['Neptune', 'Neptunus', 0x9db8ff, 6], ['Sun', 'Zon', 0xfff4d8, 95]];

interface Seen { id: Id; /** Above the horizon and bright enough for the naked eye. */ up: boolean; at: THREE.Vector3; label: HTMLElement; wide: number }
interface Sign { id: string; label: HTMLElement; wide: number; middle: THREE.Vector3; ends: THREE.Vector3[]; look: THREE.LineBasicMaterial }
interface Photo { far: Far; at: THREE.Vector3; top: THREE.Vector3 | null; layers: { map: string; /** Its height in degrees. */ high: number; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> }[]; /** When its picture came in. */ since: number }
interface Trip { /** Looks up from the telescope on the way to something else. */ hump?: number; /** From which part of the way on your head turns. */ late?: number; /** Seconds to stand still first. */ wait?: number; /** Whether the words get their room meanwhile, or give it back. */ room?: [number, number]; t: number; lasts: number; from: THREE.Quaternion; to: THREE.Quaternion; wide: [number, number]; radius: [number, number]; /** How far above the air you are, at the start and at the end. */ out: [number, number]; done?: (speed: number) => void; /** From this part of the way on you are in space, while your head still turns. */ leaves?: number }
type OnScreen = (p: THREE.Vector3) => { x: number; y: number; front: boolean };
type Put = (e: HTMLElement, x: number, y: number, on: boolean) => void;

export interface Around {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  now: Date;
  fromVector: (v: Vector) => THREE.Vector3;
  fromDegrees: (ra: number, dec: number) => THREE.Vector3;
  label: (kind: string, name: string) => HTMLElement;
  /** The colours of the landscape on the Nu screen, from far and near. */
  land: { hill: THREE.Color; field: THREE.Color; picture: HTMLCanvasElement | null };
  moon: { map: THREE.Texture; relief: THREE.Texture; turned: THREE.Quaternion };
}

/** What the naked eye can see above the horizon now. */
function aboveNow(date: number): Id[] {
  const at = new Date(date), height = heightAt(at);
  return SEEN.flatMap(([id]) => (height(Equator(id as Body, at, HERE, false, true).vec) > 0 && (id === 'Moon' || Illumination(id as Body, at).mag < 2) ? [id] : []));
}
/** How high a direction in the sky stands above the horizon, as a sine. */
function heightAt(at: Date) {
  const time = MakeTime(at), up = RotateVector(Rotation_HOR_EQJ(time, HERE), new Vector(0, 0, 1, time));
  return (v: Vector) => (v.x * up.x + v.y * up.y + v.z * up.z) / v.Length();
}

/** When everything that is now below the horizon comes up. What stands above it is left out, and what never comes up here gets null. */
export function risesAt(date: number): Record<string, number | null> {
  const found: Record<string, number | null> = {}, now = new Date(date), time = MakeTime(now), first = heightAt(now), low = -0.0145;
  const wanted = new Map<string, Vector>([
    ...SEEN.map(([id]) => [id, Equator(id as Body, now, HERE, false, true).vec] as const),
    ...FAR.map(({ id, aim: [ra, dec] }) => [id, new Vector(Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD), time)] as const)
  ].filter(([, v]) => first(v) <= low));
  for (const id of wanted.keys()) found[id] = null;
  // in a few hours a planet hardly moves among the stars; for the moon the exact time is looked up
  for (let t = date; t < date + 86_400_000 && wanted.size; t += 300_000) { const height = heightAt(new Date(t)); for (const [id, v] of wanted) if (height(v) > low) { found[id] = id === 'Moon' ? SearchRiseSet(Body.Moon, HERE, 1, now, 2)?.date.getTime() ?? t : t; wanted.delete(id); } }
  return found;
}

/** The sky as you see it when you go outside now and look up. Lives in the same drawing as the solar system, so the stars stay where they are when you leave. */
export function overhead({ scene, camera, now, fromVector, fromDegrees, label, land, moon }: Around) {
  const time = MakeTime(now), group = new THREE.Group(), toStars = Rotation_HOR_EQJ(time, HERE), axis = (x: number, y: number, z: number) => fromVector(RotateVector(toStars, new Vector(x, y, z, time))).normalize();
  const north = axis(1, 0, 0), east = axis(0, -1, 0), up = axis(0, 0, 1), direction = (id: Id) => fromVector(Equator(id as Body, now, HERE, false, true).vec).normalize(), sunny = direction('Sun');
  const towards = (azimuth: number, altitude: number) => north.clone().multiplyScalar(Math.cos(azimuth) * Math.cos(altitude)).addScaledVector(east, Math.sin(azimuth) * Math.cos(altitude)).addScaledVector(up, Math.sin(altitude));
  const spotOf = (d: THREE.Vector3) => ({ azimuth: Math.atan2(d.dot(east), d.dot(north)), altitude: Math.asin(clamp(d.dot(up), -1, 1)) });
  /** The light comes from the middle of the drawing, so far away on the right side the moon gets its real phase. */
  const stand = sunny.clone().multiplyScalar(-6000);

  const visible = new Set(aboveNow(now.getTime())), seen: Seen[] = SEEN.map(([id, name]) => ({ id, up: visible.has(id), at: direction(id), label: label('light', name), wide: 0 }));
  const moonAt = direction('Moon'), ball = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), planet({ map: moon.map, relief: moon.relief, water: null, clouds: null, lights: null, ring: null }, undefined, undefined, 1, up, new V3()));
  // a little light from the earth on the dark side
  ball.material.uniforms.night!.value = 0.012;
  ball.quaternion.copy(moon.turned);
  ball.position.copy(moonAt).multiplyScalar(REACH);

  const points = new THREE.BufferGeometry(), places = new Float32Array(seen.length * 3), tints = new Float32Array(seen.length * 3), widths = new Float32Array(seen.length), dotLook = starDots(1), lit = Illumination(Body.Moon, now).phase_fraction;
  seen.forEach(({ id }, i) => {
    const [, , color, wide] = SEEN.find(([other]) => other === id)!, dim = id === 'Moon' ? 0.13 * lit : 1;
    new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace).multiplyScalar(dim).toArray(tints, i * 3);
    widths[i] = id === 'Moon' ? 190 : wide;
  });
  for (const [name, values, n] of [['position', places, 3], ['tint', tints, 3], ['wide', widths, 1]] as const) points.setAttribute(name, new THREE.BufferAttribute(values, n));
  const lights = new THREE.Points(points, dotLook);
  /** The space station while it comes over: a bright dot that moves. */
  const flyer = { up: false, at: up.clone(), label: label('light', 'ISS'), wide: 0 }, spark = new THREE.Points(new THREE.BufferGeometry(), dotLook);
  for (const [name, values, n] of [['position', [0, 0, 0], 3], ['tint', [1, 1, 1], 3], ['wide', [17], 1]] as const) spark.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(values), n));
  spark.visible = spark.frustumCulled = false;

  const signs: Sign[] = SIGNS.map(({ id, name, lines }) => {
    const ends = lines.flatMap((line) => line.slice(1).flatMap((to, i) => [line[i]!, to])).map(([ra, dec]) => fromDegrees(ra!, dec!).normalize()), look = new THREE.LineBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    // the lines stop just before the stars
    const short = ends.map((p, i) => p.clone().lerp(ends[i % 2 ? i - 1 : i + 1]!, 0.07).multiplyScalar(800)), drawing = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(short), look);
    drawing.frustumCulled = false;
    group.add(drawing);
    return { id, label: label('sign', name), wide: 0, middle: ends.reduce((sum, p) => sum.add(p), new V3()).normalize(), ends, look };
  });
  const photos: Photo[] = FAR.map((far) => {
    let topmost: THREE.Vector3 | null = null;
    const layers = far.layers.map(({ map, corners }, i) => {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), photo(i > 0)), [a, b, c, d] = corners.map(([ra, dec]) => fromDegrees(ra, dec).normalize().multiplyScalar(700)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
      mesh.geometry.setFromPoints([a, b, c, a, c, d]).setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), 2));
      mesh.frustumCulled = false;
      mesh.renderOrder = 1 + i;
      group.add(mesh);
      topmost = d.clone().sub(a).normalize();
      return { map, high: a.angleTo(d) / RAD, mesh };
    });
    return { far, at: fromDegrees(...far.aim).normalize(), top: far.upright ? topmost : null, layers, since: 0 };
  });
  const farOf = (what: string | null) => photos.find((p) => p.far.id === what);
  const winds = (['Noord', 'Oost', 'Zuid', 'West'] as const).map((name, i) => ({ label: label('wind', name), at: towards(i * 90 * RAD, -4.5 * RAD), wide: 0 }));

  const air = outside(up, sunny, land.hill, land.field), shell = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), air);
  shell.renderOrder = 5;
  for (const o of [lights, shell]) o.frustumCulled = false;
  const house = land.picture && houseOf(land.picture), side = new V3();
  if (house) group.add(house.mesh);
  group.add(ball, lights, spark, shell);
  group.visible = false;
  scene.add(group);

  let afterglow = 0, radius = DRAWN, chosen: string | null = null, trip: Trip | null = null, open = 62;
  const look = { azimuth: 180 * RAD, altitude: 35 * RAD, open }, wish = { ...look }, aim = new THREE.Object3D(), matrix = new THREE.Matrix4();
  /** Next to a moon that is drawn too large, a planet moves over: it keeps its real distance to the edge. */
  function drawnAt(d: THREE.Vector3, size = radius) {
    const apart = d.angleTo(moonAt) / RAD;
    if (apart > 14 || apart < 1e-3) return d.clone();
    return d.clone().applyAxisAngle(new V3().crossVectors(moonAt, d).normalize(), (size - REAL) * (1 - apart / 14) * RAD);
  }
  function resize(size: number) {
    radius = size;
    ball.scale.setScalar(REACH * Math.tan(size * RAD));
    seen.forEach(({ id, at }, i) => (id === 'Moon' ? at.clone().multiplyScalar(REACH * 1.2) : drawnAt(at).multiplyScalar(REACH * 0.9)).toArray(places, i * 3));
    points.attributes.position!.needsUpdate = true;
  }
  const facing = (d: THREE.Vector3, top: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(matrix.lookAt(new V3(), d, top));
  const middleOf = (what: string) => what === 'ISS' && flyer.up ? flyer.at : seen.find((s) => s.id === what)?.at ?? signs.find((s) => s.id === what)?.middle ?? farOf(what)?.at;
  function face(what: string, tall: boolean) {
    const to = middleOf(what);
    if (!to) return;
    const { azimuth, altitude } = spotOf(to);
    wish.azimuth = look.azimuth + Math.atan2(Math.sin(azimuth - look.azimuth), Math.cos(azimuth - look.azimuth));
    const photo = farOf(what);
    // through the telescope exactly at it, and otherwise so that the horizon can be seen as well
    wish.altitude = photo || altitude < 0 ? altitude : clamp(altitude * (tall ? 0.92 : 0.86), (tall ? 9 : 17) * RAD, 80 * RAD);
    wish.open = photo ? 2 * Math.atan(Math.tan((photo.far.wide / 2) * RAD) / (tall ? camera.aspect * 0.94 : 0.8)) / RAD : open;
  }
  /** Through a telescope there is no up or down, so what everybody knows standing upright is shown that way. */
  const topOf = (what: string | null) => farOf(what)?.top ?? up;
  const turnedTo = (v: typeof look) => facing(towards(v.azimuth, v.altitude), topOf(chosen)), turned = () => turnedTo(look);
  /** How you look when the horizon stands where it is drawn on the Nu screen. The house stands in that direction. */
  const start = { ...look };
  /** What you looked at when you went home. It stays in sight on the way. */
  let left: string | null = null;
  resize(DRAWN);

  return {
    group, stand,
    busy: () => !!trip,
    /** How far the picture has moved over to leave room for words, as long as that goes along with a movement. */
    room: () => trip?.room && trip.room[0] + (trip.room[1] - trip.room[0]) * glide(trip.t),
    towards,
    /** How much of the air is still around you: 1 on the ground, 0 in space. */
    level: () => 1 - (air.uniforms.out_!.value as number),
    /** How bright the Milky Way may be: less through the ground, where its bright middle can be, and hardly at all behind a photograph. */
    haze: () => (1 - (air.uniforms.through!.value as number) * 0.6) * (1 - (air.uniforms.lens!.value as number) * 0.85),
    /** The direction in which it is drawn when the moon has this radius. */
    drawnAt: (id: Id, size: number) => (id === 'Moon' ? moonAt.clone() : drawnAt(direction(id), size)),
    /** Chooses something to look at, or nothing. */
    choose(what: string | null, tall: boolean, turn = true, lasts = 0) {
      const was = farOf(chosen), next = farOf(what);
      chosen = what;
      if (next) next.since = 0;
      if (!what && was) wish.open = open;
      if (!what && was?.top && group.visible) trip = { t: 0, lasts: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.01 : 1.8, from: camera.quaternion.clone(), to: turned(), wide: [camera.fov, open], radius: [radius, radius], out: [0, 0], hump: 0 };
      if (!what || !turn) return;
      face(what, tall);
      if (!group.visible) { Object.assign(look, wish); return; }
      if (!lasts) return;
      // your head turns, and if you look through the telescope your eye leaves it first
      const from = camera.quaternion.clone(), to = turnedTo(wish), far = new V3(0, 0, -1).applyQuaternion(from).angleTo(towards(wish.azimuth, wish.altitude));
      trip = { t: 0, lasts: lasts * (1.4 + far * 0.9 + (farOf(what) ? 1.9 : 0) + (was ? 1 : 0)), from, to, wide: [camera.fov, wish.open], radius: [radius, radius], out: [0, 0], late: was && far > 0.05 ? 0.24 : 0, hump: far > 0.05 && Math.max(camera.fov, wish.open) < 30 ? Math.log(Math.max(1, Math.min(48, 18 + far * 40) / Math.sqrt(camera.fov * wish.open))) : 0 };
      Object.assign(look, wish);
    },
    /** Its picture has come in. */
    show(name: string, map: THREE.Texture) { for (const p of photos) for (const l of p.layers) if (l.map === name) l.mesh.material.uniforms.map!.value = map; },
    /** Takes its pictures away, except those that one of the others still uses. */
    clear(what: string, others: string[]) {
      const kept = new Set(others.flatMap((o) => farOf(o)?.layers.map((l) => l.map) ?? [])), gone: [string, THREE.Texture][] = [];
      for (const { map } of farOf(what)?.layers ?? []) if (!kept.has(map)) for (const p of photos) for (const l of p.layers) if (l.map === map) { const u = l.mesh.material.uniforms.map!; if (u.value) gone.push([map, u.value as THREE.Texture]); u.value = null; }
      return gone;
    },
    /** The pictures that it still needs. */
    needs: (what: string | null) => farOf(what)?.layers.filter((l) => !l.mesh.material.uniforms.map!.value).map((l) => l.map) ?? [],
    chosen: () => chosen,
    /** Whether you have turned away from what you chose. */
    away: () => !!chosen && towards(wish.azimuth, wish.altitude).angleTo(middleOf(chosen) ?? up) > wish.open * 0.62 * RAD,
    facing: () => towards(look.azimuth, look.altitude),
    /** How large the moon is drawn, in degrees from the middle to the edge. */
    size: DRAWN,
    /** Starts at the house, with the horizon as far from the middle as it is drawn, and raises your eyes to what you came for. `low` is from -1 to 1. */
    begin(low: number, tall: boolean, lasts: number, done: () => void) {
      wish.open = open = tall ? 72 : 62;
      if (chosen) face(chosen, tall);
      Object.assign(start, wish, { altitude: Math.atan(Math.tan((open / 2) * RAD) * low) });
      group.visible = true;
      resize(DRAWN);
      Object.assign(look, wish);
      trip = lasts ? { wait: 0.2, room: [0, 1], t: 0, lasts, from: turnedTo(start), to: turned(), wide: [open, open], radius: [DRAWN, DRAWN], out: [0, 0], done } : null;
      if (!lasts) done();
    },
    /** Whoever wants something else during the first look up does not have to wait for it. */
    interrupt() {
      if (!trip || trip.out[0] || trip.out[1]) return;
      Object.assign(look, spotOf(new V3(0, 0, -1).applyQuaternion(camera.quaternion)), { open: camera.fov });
      Object.assign(wish, look, { open: wish.open });
      trip = null;
    },
    /** Lowers your eyes to the house again. From deep in the telescope you come out of it first, and that takes longer. Tells how many seconds. */
    home(room: number): number {
      if (trip?.out[1] === 1) return 0.9;
      const deep = Math.log(Math.max(1, start.open / camera.fov)), lasts = Math.min(4.6, 0.9 + deep * 0.85);
      left = chosen;
      chosen = null;
      trip = { room: [room, 0], t: 0, lasts, from: camera.quaternion.clone(), to: turnedTo(start), late: deep > 0.7 ? 0.4 : 0, wide: [camera.fov, start.open], radius: [radius, radius], out: [air.uniforms.out_!.value as number, 0] };
      Object.assign(look, start);
      Object.assign(wish, start);
      return lasts;
    },
    /** Drops out of space right down to the house. */
    arrive(lasts: number) {
      chosen = null;
      Object.assign(look, start);
      Object.assign(wish, start);
      group.visible = true;
      resize(DRAWN);
      trip = { room: [0, 0], t: 0, lasts, from: turnedTo({ ...start, altitude: start.altitude + 0.6 }), to: turnedTo(start), wide: [start.open, start.open], radius: [DRAWN, DRAWN], out: [0.3, 0] };
      air.uniforms.out_!.value = 0.3;
    },
    /** Puts the house where it is drawn on the Nu screen. `project` sets the lens, `dot` makes a place on the screen from -1 to 1. */
    settle(drawn: DOMRect, project: () => void, dot: (x: number, y: number) => THREE.Vector3) {
      const kept = camera.quaternion.clone(), fov = camera.fov, d = towards(start.azimuth, start.altitude);
      camera.position.copy(stand);
      camera.quaternion.copy(turnedTo(start));
      camera.fov = start.open;
      project();
      side.crossVectors(towards(start.azimuth, 0), up).normalize();
      house?.settle(drawn, (x, y) => { const p = dot(x, y).unproject(camera).sub(stand); return p.multiplyScalar(REACH / p.dot(d)); });
      camera.quaternion.copy(kept);
      camera.fov = fov;
    },
    map: house?.map,
    /** Comes down to the ground, from the direction in which the camera looks now. */
    enter(lasts: number, tall: boolean) {
      wish.open = look.open = open = tall ? 72 : 62;
      if (chosen) { face(chosen, tall); Object.assign(look, wish); }
      group.visible = true;
      resize(DRAWN);
      trip = lasts ? { t: 0, lasts, from: camera.quaternion.clone(), to: turned(), wide: [camera.fov, look.open], radius: [DRAWN, DRAWN], out: [1, 0] } : null;
      air.uniforms.out_!.value = lasts ? 1 : 0;
    },
    /** Rises, with your eyes on this direction, until only space is left. */
    leave(to: THREE.Vector3, wide: number, size: number, lasts: number, done: (speed: number) => void) {
      trip = { t: 0, leaves: 0.74, lasts, from: camera.quaternion.clone(), to: facing(to, new V3(0, 1, 0)), wide: [look.open, wide], radius: [DRAWN, size], out: [0, 1], done };
    },
    /** The glow around the lights fades while you are already on your way. */
    linger(dt: number) {
      if (afterglow <= 0) return;
      afterglow = Math.max(0, afterglow - dt / 0.9);
      dotLook.uniforms.gain!.value = afterglow * afterglow;
      group.position.copy(camera.position);
      group.visible = afterglow > 0;
    },
    hide(glows = false) { afterglow = glows ? 1 : 0; group.visible = glows; for (const o of group.children) o.visible = o === lights; trip = null; for (const e of [...seen, flyer, ...signs, ...winds]) e.label.style.opacity = '0'; },
    drag(dx: number, dy: number, height: number) {
      const step = (look.open * RAD) / height, top = topOf(chosen);
      if (top !== up) {
        // the picture is turned, so your finger is as well
        const d = towards(look.azimuth, look.altitude), right = new V3().crossVectors(d, up).normalize(), above = new V3().crossVectors(right, d), roll = Math.atan2(top.dot(right), top.dot(above));
        [dx, dy] = [dx * Math.cos(roll) - dy * Math.sin(roll), dx * Math.sin(roll) + dy * Math.cos(roll)];
      }
      wish.azimuth -= (dx * step) / Math.max(0.25, Math.cos(look.altitude));
      wish.altitude = clamp(wish.altitude + dy * step, -4 * RAD, 88 * RAD);
    },
    zoom(factor: number) { const photo = farOf(chosen); wish.open = clamp(wish.open * factor, photo ? photo.far.wide * 0.35 : 16, 84); },
    move(dt: number, ratio: number) {
      if (trip) {
        // the first pictures can come slowly, so it only starts once they follow each other smoothly
        if (trip.wait && trip.wait > 0) trip.wait -= dt < 0.04 ? dt : dt / 3; else trip.t = Math.min(1, trip.t + dt / trip.lasts);
        const { t, from, to, wide, radius: size, out, done, lasts, leaves = 1 } = trip, part = Math.min(1, t / leaves), k = out[1] ? part * part : soft(part);
        camera.quaternion.slerpQuaternions(from, to, glide(clamp((t - (trip.late ?? 0)) / ((trip.hump !== undefined && wide[1] < 40 ? 0.76 : 1) - (trip.late ?? 0)), 0, 1)));
        // zooming goes in proportion, and to somewhere else with a wider view in between
        const zoom = trip.hump !== undefined ? soft(clamp((t - (wide[1] < wide[0] ? 0.3 : 0)) / 0.7, 0, 1)) : trip.late ? soft(Math.min(1, t / 0.7)) : k;
        camera.fov = Math.min(80, Math.exp(Math.log(wide[0]) * (1 - zoom) + Math.log(wide[1]) * zoom + (trip.hump ?? 0) * Math.sin(Math.PI * t) ** 2));
        if (size[0] !== size[1]) resize(size[0] + (size[1] - size[0]) * k);
        air.uniforms.out_!.value = out[0] + (out[1] - out[0]) * k;
        if (t >= leaves) {
          trip = null;
          // how fast everything grows at this moment
          done?.((2 * Math.log(Math.tan((wide[0] / 2) * RAD) / Math.tan((wide[1] / 2) * RAD))) / (lasts * leaves));
        }
      } else {
        const k = 1 - Math.exp(-dt * 9);
        look.azimuth += (wish.azimuth - look.azimuth) * k;
        look.altitude += (wish.altitude - look.altitude) * k;
        look.open += (wish.open - look.open) * k;
        camera.quaternion.copy(turned());
        camera.fov = look.open;
      }
      for (const s of signs) s.look.opacity += ((s.id === chosen && !trip ? 0.75 : 0) - s.look.opacity) * (1 - Math.exp(-dt * 6));
      const photo = farOf(chosen ?? left), goal = chosen ?? (trip && trip.t < 0.72 ? left : null), down = !!goal && (middleOf(goal)?.dot(up) ?? 1) < 0.02, close = 1 - soft(clamp((camera.fov - 5) / 30, 0, 1)), ease = 1 - Math.exp(-dt * 2.2), u = air.uniforms;
      u.through!.value += ((down ? 1 : 0) - (u.through!.value as number)) * ease;
      u.lens!.value = close;
      house?.fade(1 - Math.max(u.through!.value as number, close));
      for (const p of photos) p.layers.forEach(({ mesh, high }, i) => {
        const has = !!mesh.material.uniforms.map!.value, light = mesh.material.uniforms.light!;
        // hardly anything at first, as with the naked eye, and it opens up as you zoom in. A sharper one only takes over when you are near
        const near = (of: number) => 1 - soft(clamp((camera.fov - of * 1.7) / (of * 5), 0, 1)), finer = p.layers[i + 1];
        // and then the wide one steps back, more so when it is too coarse from this close
        const sight = i ? near(high) : (0.16 + 0.94 * close) * (finer?.mesh.material.uniforms.map!.value ? 1 - near(finer.high) * Math.min(0.96, high / finer.high / 18) : 1);
        light.value += ((has ? (p === photo ? sight : i ? 0 : 0.1 * (1 - close)) : 0) - (light.value as number)) * ease;
        mesh.visible = has && (light.value as number) > 0.004;
      });
      // while you look it comes a little closer, too slowly to notice
      if (photo && !trip) { photo.since += dt; if (photo.since < 40) wish.open *= 1 - dt * 0.0035; }
      dotLook.uniforms.ratio!.value = ratio;
      camera.position.copy(stand);
      camera.near = 0.5;
      group.position.copy(stand);
      if (afterglow >= 0) { afterglow = -1; group.visible = true; dotLook.uniforms.gain!.value = 1; for (const o of group.children) o.visible = true; }
      spark.visible = flyer.up;
      house?.sink(air.uniforms.out_!.value as number, side);
    },
    /** Where the space station is in the sky, or null while it cannot be seen. */
    station(at: THREE.Vector3 | null) { flyer.up = !!at; if (at) { flyer.at.copy(at); spark.position.copy(at).multiplyScalar(REACH * 0.9); } },
    measure() { for (const e of [...seen, flyer, ...signs, ...winds]) e.wide = e.label.offsetWidth; },
    /** What is under a finger: first the lights, then the constellations. */
    under(x: number, y: number, onScreen: OnScreen): string | null {
      let best: string | null = null, nearest = 34;
      for (const s of seen) { if (!s.up && s.id !== chosen) continue; const p = onScreen(aim.position.copy(drawnAt(s.at)).multiplyScalar(REACH).add(stand)), d = Math.hypot(p.x - x, p.y - y); if (p.front && d < nearest) { nearest = d; best = s.id; } }
      if (flyer.up) { const p = onScreen(aim.position.copy(flyer.at).multiplyScalar(REACH).add(stand)); if (p.front && Math.hypot(p.x - x, p.y - y) < nearest) best = 'ISS'; }
      if (best) return best;
      nearest = 30;
      // a name counts as well, for those who aim at it
      for (const s of signs) { const p = onScreen(aim.position.copy(s.middle).multiplyScalar(REACH).add(stand)), d = Math.hypot(Math.max(0, Math.abs(p.x - x) - s.wide / 2), p.y - y); if (p.front && s.middle.dot(up) > 0.06 && d < 22) return s.id; }
      for (const s of signs) for (let i = 0; i < s.ends.length; i += 2) {
        const [a, b] = [s.ends[i]!, s.ends[i + 1]!].map((e) => onScreen(aim.position.copy(e).multiplyScalar(REACH).add(stand))) as [ReturnType<OnScreen>, ReturnType<OnScreen>];
        if (!a.front || !b.front || (s.ends[i]!.dot(up) < 0 && s.ends[i + 1]!.dot(up) < 0)) continue;
        const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(a.x + dx * t - x, a.y + dy * t - y);
        if (d < nearest) { nearest = d; best = s.id; }
      }
      return best;
    },
    names(onScreen: OnScreen, put: Put, box: { left: number; top: number; right: number; bottom: number }, rem: number) {
      const taken: { x: number; y: number; w: number }[] = [], line = rem * 0.45;
      const place = (e: { label: HTMLElement; wide: number }, d: THREE.Vector3, beside: number | null, on: boolean) => {
        const s = onScreen(aim.position.copy(d).multiplyScalar(REACH).add(stand)), w = e.wide, y = s.y - line, x = beside === null ? s.x - w / 2 : s.x + beside + w < box.right ? s.x + beside : s.x - beside - w;
        const free = on && !trip && s.front && x > box.left && x + w < box.right && y > box.top && y < box.bottom && !taken.some((o) => x < o.x + o.w + 6 && o.x < x + w + 6 && Math.abs(o.y - y) < rem * 1.15);
        if (free) taken.push({ x, y, w });
        put(e.label, x, y, free);
      };
      const perDegree = (box.bottom ? camera.view!.fullHeight : 1) / camera.fov;
      for (const s of seen) place(s, drawnAt(s.at), s.id === 'Moon' ? radius * perDegree + 9 : s.id === 'Sun' ? 34 : 13, (s.up || s.id === chosen) && camera.fov > 14);
      place(flyer, flyer.at, 14, flyer.up && camera.fov > 14);
      for (const w of winds) place(w, w.at, null, camera.fov > 14);
      for (const s of [...signs].sort((a, b) => Number(b.id === chosen) - Number(a.id === chosen))) { s.label.classList.toggle('on', s.id === chosen); place(s, s.middle, null, s.middle.dot(up) > 0.06 && camera.fov > 14); }
    }
  };
}
