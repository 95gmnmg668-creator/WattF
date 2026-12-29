import { Body, GeoVector, HelioVector, MakeTime, MoonPhase, type AstroTime } from 'astronomy-engine';
import * as THREE from 'three';
import { bodyOf, shadowOn, type Happening } from '../../../shared/almanac.ts';
import { HOUR } from '../../../shared/time.ts';
import { backdropOf } from './backdrop.ts';
import { BODIES, type Id } from './bodies.ts';
import { fromPlace, fromVector, stand } from './frame.ts';
import { handsOn } from './hands.ts';
import { album, plain } from './maps.ts';
import { put } from './names.ts';
import { corona, glow, planet, RING, rings, starDots, sun } from './shaders.ts';

const V3 = THREE.Vector3, RAD = Math.PI / 180, DAY = 24 * HOUR, KM = 149_597_870.7, FOV = 50, TAN = Math.tan((FOV / 2) * RAD);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Orbit of the earth in the drawing, when the distances between the planets are real. */
const AU = 5;

/** How long before and after it the story runs, in ms. */
export function spanOf({ kind, about }: Happening): number {
  if (kind === 'lunar') return 3.4 * HOUR;
  if (kind === 'solar') return 2 * HOUR;
  if (kind === 'full') return 14.7 * DAY;
  if (kind === 'meeting') return about[0] === 'Maan' ? 2.5 * DAY : 25 * DAY;
  if (kind === 'opposition') return 190 * DAY;
  if (kind === 'elongation') return about[0] === 'Venus' ? 130 * DAY : 30 * DAY;
  if (kind === 'shower') return 9 * DAY;
  return 182.6 * DAY;
}

export interface StoryOptions { canvas: HTMLCanvasElement; names: HTMLElement; happening: Happening; /** The system has taken the graphics chip away. */ lost: () => void }
export interface Story { /** Shows that moment, in ms. */ show: (ms: number) => void; stop: () => void }
/** What one story puts in the scene, and what it does with it at a certain moment. */
interface Act { /** What stays in view: the middle, and how far it reaches around that. */ aim: THREE.Vector3; reach: number; turn: number; high: number; move: (ms: number) => void; /** The camera goes along. */ follow?: (ms: number) => Partial<{ aim: THREE.Vector3; reach: number; turn: number }> }

/** Draws in the solar system why something looks the way it does from here. Throws when the screen has no 3D. */
export async function openStory({ canvas, names, happening, lost }: StoryOptions, signal: AbortSignal): Promise<Story> {
  const { kind, about, peak } = happening, middle = MakeTime(new Date(peak)), span = spanOf(happening);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  canvas.addEventListener('webglcontextlost', lost);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 2000), pictures = album(renderer, signal), sphere = new THREE.SphereGeometry(1, 96, 64);
  let ratio = Math.min(devicePixelRatio, 2);
  const dots = starDots(ratio), { dome, dots: stars, target } = backdropOf(renderer, camera, (ra, dec) => fromPlace(ra, dec, middle), dots);
  // fainter than from the ground, because lines and names have to be read in front of it
  (dome.material as THREE.MeshBasicMaterial).color.setScalar(0.38);
  scene.add(dome, stars);
  const clocks: THREE.IUniform<number>[] = [], waiting: Promise<unknown>[] = [];

  function release() {
    canvas.removeEventListener('webglcontextlost', lost);
    pictures.release();
    scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) { (o.geometry as THREE.BufferGeometry).dispose(); for (const m of [o.material].flat() as THREE.Material[]) m.dispose(); } });
    target.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    names.replaceChildren();
  }

  // ---------------------------------------------------------------- what there is to put in it
  interface Ball { group: THREE.Group; ball: THREE.Mesh; size: number; put: (at: THREE.Vector3) => void; stand: (t: AstroTime) => void }
  /** The sun stands in the middle of the drawing, and everything gets its light from there. */
  function ball(id: Id, size: number): Ball {
    const info = BODIES.find((b) => b.id === id)!, { air, tint } = info, key = id.toLowerCase(), earth = id === 'Earth', none = () => plain(0, 0, 0, 0), group = new THREE.Group(), centre = new V3(), pole = new V3(0, 1, 0);
    const map = plain(...tint), relief = info.relief ? plain(128, 128, 255) : null, water = earth ? none() : null, clouds = earth ? none() : null, lights = earth ? none() : null, ring = id === 'Saturn' ? none() : null;
    for (const t of [map, relief, water, clouds, lights, ring]) if (t) pictures.keep(t);
    const look = id === 'Sun' ? sun(map) : planet({ map, relief, water, clouds, lights, ring }, air, info.wind, size, pole, centre), mesh = new THREE.Mesh(sphere, look);
    mesh.scale.set(size, size * (1 - (info.flat ?? 0)), size);
    group.add(mesh);
    clocks.push(look.uniforms.time as THREE.IUniform<number>);
    if (look.uniforms.night) look.uniforms.night.value = 0.05;
    let edge: THREE.Mesh | null = null, flat: THREE.Mesh | null = null, around: THREE.ShaderMaterial | null = null;
    if (id === 'Sun') {
      const halo = corona(), light = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), halo);
      light.scale.setScalar(size * 7);
      light.frustumCulled = false;
      light.renderOrder = 2;
      clocks.push(halo.uniforms.time as THREE.IUniform<number>);
      group.add(light);
    }
    if (air) { edge = new THREE.Mesh(sphere, glow(air, 1.06)); edge.scale.copy(mesh.scale).multiplyScalar(1.06); group.add(edge); }
    if (ring) { around = rings(ring, size, pole, centre); flat = new THREE.Mesh(new THREE.RingGeometry(...RING, 200, 1), around); flat.scale.setScalar(size); flat.renderOrder = 1; group.add(flat); }
    const wear = async (uniform: string, name: string, round = true) => { const t = await pictures.map(name, { once: true, round }); if (t) for (const u of [look.uniforms, around?.uniforms]) if (u?.[uniform]) u[uniform].value = t; };
    waiting.push(wear('map', `${key}.webp`));
    if (relief) waiting.push(wear('relief', `${key}-relief.jpg`));
    if (earth) waiting.push(wear('water', 'earth-water.webp'), wear('clouds', 'earth-clouds.webp'), wear('lights', 'earth-night.webp'));
    if (ring) waiting.push(wear('ring', 'rings.png', false));
    scene.add(group);
    const made: Ball = {
      group, ball: mesh, size, put: (at) => { group.position.copy(at); centre.copy(at); },
      stand: (t) => { pole.copy(stand(mesh, id as Body, t)); edge?.quaternion.copy(mesh.quaternion); flat?.quaternion.setFromUnitVectors(new V3(0, 0, 1), pole); }
    };
    made.stand(middle);
    return made;
  }

  /** A thin line of light between two points, equally wide everywhere on the screen. */
  function beam(color: number, much = 0.8) {
    const m = new THREE.LineBasicMaterial({ color: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace), transparent: true, opacity: much, blending: THREE.AdditiveBlending, depthWrite: false }), g = new THREE.BufferGeometry().setFromPoints([new V3(), new V3()]), line = new THREE.Line(g, m), at = g.getAttribute('position') as THREE.BufferAttribute;
    line.frustumCulled = false;
    scene.add(line);
    return { line, between: (a: THREE.Vector3, b: THREE.Vector3) => { at.setXYZ(0, a.x, a.y, a.z); at.setXYZ(1, b.x, b.y, b.z); at.needsUpdate = true; }, glow: (x: number) => { m.opacity = x * much; } };
  }
  function trail(points: THREE.Vector3[], color = 0x8fa4c8, much = 0.42) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace), transparent: true, opacity: much, blending: THREE.AdditiveBlending, depthWrite: false }));
    line.frustumCulled = false;
    scene.add(line);
    return line;
  }
  /** Where there is less light behind something, as a see-through cone from one ring to another. */
  function cone(color: number, much: number) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace), transparent: true, opacity: much, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(mesh);
    return (a: THREE.Vector3, wideA: number, b: THREE.Vector3, wideB: number) => {
      const d = b.clone().sub(a), long = d.length();
      mesh.geometry.dispose();
      mesh.geometry = new THREE.CylinderGeometry(wideB, wideA, long, 64, 1, true);
      mesh.position.copy(a).addScaledVector(d, 0.5);
      mesh.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.normalize());
    };
  }
  /** The shadow of one ball on another: a dark core, and around it a part of the light. */
  function shadeOn(on: Ball, core: readonly [number, number, number], strong: number) {
    const m = new THREE.ShaderMaterial({
      uniforms: { from_: { value: new V3() }, along: { value: new V3(1, 0, 0) }, inner: { value: 0 }, outer: { value: 1 }, core: { value: new V3(...core) }, strong: { value: strong } }, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec3 vW;uniform vec3 from_,along,core;uniform float inner,outer,strong;
void main(){vec3 p=vW-from_;float a=dot(p,along);if(a<0.)discard;float d=length(p-along*a),half_=1.-smoothstep(inner,outer,d),full=1.-smoothstep(inner*.93,inner*1.04,d);
 gl_FragColor=vec4(core*full,max(half_*.62,full*strong));}`
    }), mesh = new THREE.Mesh(sphere, m);
    mesh.scale.copy(on.ball.scale).multiplyScalar(1.012);
    mesh.renderOrder = 3;
    on.group.add(mesh);
    return m.uniforms as { from_: THREE.IUniform<THREE.Vector3>; along: THREE.IUniform<THREE.Vector3>; inner: THREE.IUniform<number>; outer: THREE.IUniform<number> };
  }

  const labels: { e: HTMLElement; at: () => THREE.Vector3; beside: number; shown: () => boolean; width: number }[] = [];
  function label(text: string, at: () => THREE.Vector3, beside: number | (() => number) = 0, shown: () => boolean = () => true) {
    const e = document.createElement('span');
    e.textContent = text;
    names.append(e);
    labels.push({ e, at, get beside() { return typeof beside === 'number' ? beside : beside(); }, shown, width: 0 });
    return (to: string) => { if (e.textContent !== to) { e.textContent = to; labels.find((l) => l.e === e)!.width = 0; } };
  }
  const named = (b: Ball, id: Id) => label(BODIES.find((i) => i.id === id)!.name, () => b.group.position, b.size);
  /** A small mark on the earth where we live. */
  function home(earth: Ball) {
    const at = new V3(Math.cos(52.1 * RAD) * Math.cos(5.3 * RAD), Math.sin(52.1 * RAD), -Math.cos(52.1 * RAD) * Math.sin(5.3 * RAD)), dot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd98a })), spot = new V3();
    dot.position.copy(at).multiplyScalar(1.01);
    earth.ball.add(dot);
    const where = () => dot.getWorldPosition(spot);
    label('Nederland', where, 0.04, () => where().sub(earth.group.position).normalize().dot(eyeAt.copy(camera.position).sub(earth.group.position).normalize()) > 0.2);
  }
  const eyeAt = new V3(), helio = (body: Body, ms: number) => fromVector(HelioVector(body, new Date(ms))).multiplyScalar(AU), towards = (body: Body, ms: number) => fromVector(GeoVector(body, new Date(ms), true)).normalize();
  const orbit = (body: Body, days: number) => trail(Array.from({ length: 361 }, (_, i) => helio(body, peak + (i / 360) * days * DAY)));
  const yearOf = (id: string) => BODIES.find((b) => b.id === id)!.year!;
  /** Looks with the way from one to the other going up on the screen, or slanting when there is more room beside it. */
  const alongside = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(a.x - b.x, a.z - b.z) - (tall() ? 0.32 : 0.12);

  // ---------------------------------------------------------------- the stories
  let width = 1, height = 1;
  const tall = () => width < height;
  const UP = new V3(0, 1, 0);

  /** The earth and the moon, as large as they are to each other, but much closer together. */
  function shadows(): Act {
    const earth = ball('Earth', 1), moon = ball('Moon', 0.2725), solar = kind === 'solar', far = solar ? 5 : 7;
    const away = towards(Body.Sun, peak).negate(), E = away.clone().multiplyScalar(90);
    ball('Sun', 6);
    earth.put(E);
    const dark = cone(solar ? 0x8a8fa0 : 0x9a4a30, 0.13), half = cone(0x5a6a8c, 0.1), shade = solar ? shadeOn(earth, [0, 0, 0], 0.96) : shadeOn(moon, [0.3, 0.09, 0.04], 0.72);
    named(moon, 'Moon');
    if (solar) home(earth); else named(earth, 'Earth');
    label('Naar de zon', () => E.clone().addScaledVector(away, solar ? -7.2 : -2.6));
    if (!solar) label('Schaduw van de aarde', () => E.clone().addScaledVector(away, 4).addScaledVector(UP, -1.1));
    const path = trail([], 0xbfd0ee, 0.4), way: THREE.Vector3[] = [];
    // the moon stands where it really is beside the line through the sun and the earth, and moves along it at its real pace
    const place = (ms: number) => {
      const time = new Date(ms), s = towards(Body.Sun, ms), m = fromVector(GeoVector(Body.Moon, time, true)).multiplyScalar(KM / 6378.1), off = m.clone().addScaledVector(s, -m.dot(s));
      // seen along the line of today, so that the earth does not have to move
      return E.clone().addScaledVector(away, solar ? -far : far).add(off);
    };
    for (let i = 0; i <= 40; i++) way.push(place(peak + ((i - 20) / 20) * span));
    path.geometry.setFromPoints(way);
    const side = new V3().crossVectors(UP, away).normalize(), look = solar ? away.clone().multiplyScalar(-1).addScaledVector(side, tall() ? 1.1 : 1.5) : side.clone().addScaledVector(away, -0.9);
    return {
      aim: E.clone().addScaledVector(away, solar ? -2 : 3.2).addScaledVector(UP, solar || tall() ? 0 : 0.9), reach: solar ? 3.6 : tall() ? 4 : 4.8, turn: Math.atan2(look.x, look.z), high: solar ? 0.3 : 0.28,
      move: (ms) => {
        const at = place(ms), time = MakeTime(new Date(ms));
        moon.put(at);
        moon.stand(time);
        earth.stand(time);
        if (solar) {
          dark(at, 0.2725, at.clone().addScaledVector(away, far), 0.02);
          half(at, 0.2725, at.clone().addScaledVector(away, far), 0.545);
          shade.from_.value.copy(at); shade.inner.value = 0.035; shade.outer.value = 0.545;
        } else {
          const { inner, outer } = shadowOn(ms), end = E.clone().addScaledVector(away, far + 2.4), k = (far + 2.4) / far;
          dark(E, 1, end, 1 + (inner - 1) * k);
          half(E, 1, end, 1 + (outer - 1) * k);
          shade.from_.value.copy(E); shade.inner.value = inner; shade.outer.value = outer;
        }
        shade.along.value.copy(away);
      }
    };
  }

  /** One month around the earth, with the light from one side. */
  function month(): Act {
    const earth = ball('Earth', 0.62), moon = ball('Moon', 0.24), s = towards(Body.Sun, peak), E = s.clone().multiplyScalar(-90), side = new V3().crossVectors(UP, s).normalize();
    ball('Sun', 6);
    earth.put(E);
    const place = (ms: number) => {
      const time = new Date(ms), g = fromVector(GeoVector(Body.Moon, time, true)), d = g.length() * KM, phase = MoonPhase(time) * RAD, r = 3.6 * (1 + 2.6 * (d / 384_400 - 1));
      // the tilt of its orbit is drawn larger, otherwise it would go through the shadow every month
      return E.clone().addScaledVector(s, Math.cos(phase) * r).addScaledVector(side, Math.sin(phase) * r).addScaledVector(UP, (g.y / g.length()) * r * 2.6);
    };
    const round = Array.from({ length: 181 }, (_, i) => place(peak + ((i - 90) / 90) * span));
    // the next month does not begin at quite the same spot, so the ends bend towards each other
    const gap = round.at(-1)!.clone().sub(round[0]!);
    round.forEach((p, i) => p.addScaledVector(gap, i < 50 ? 0.5 * (1 - smooth(0, 50, i)) : i > 130 ? -0.5 * smooth(130, 180, i) : 0));
    trail(round, 0xbfd0ee, 0.5);
    cone(0x9a4a30, 0.12)(E, 0.62, E.clone().addScaledVector(s, -4.6), 0.36);
    named(earth, 'Earth');
    named(moon, 'Moon');
    label('Naar de zon', () => E.clone().addScaledVector(s, 4.7));
    const ray = beam(0xffd98a, 0.35);
    ray.between(E.clone().addScaledVector(s, 0.7), E.clone().addScaledVector(s, 4.6));
    const look = side.clone().negate().addScaledVector(s, 1.6);
    return { aim: E, reach: 4.4, turn: Math.atan2(look.x, look.z), high: 0.62, move: (ms) => { moon.put(place(ms)); const t = MakeTime(new Date(ms)); moon.stand(t); earth.stand(t); } };
  }

  /** From the earth to what seems to stand next to each other. The distances between the planets are real, the moon stands much too far away. */
  function sights(): Act {
    const others = about.filter((n) => n !== 'Maan'), moonlit = others.length < about.length, E = helio(Body.Earth, peak), at = others.map((n) => helio(bodyOf(n), peak));
    const all = [new V3(), E, ...at], aim = all.reduce((a, b) => a.clone().add(b), new V3()).divideScalar(all.length), reach = Math.max(...all.map((p) => p.distanceTo(aim))) * 1.12, k = reach / 6;
    ball('Sun', 0.34 * k);
    const earth = ball('Earth', 0.2 * k), moon = moonlit ? ball('Moon', 0.1 * k) : null, far = Math.min(...at.map((p) => p.distanceTo(E))) * 0.42;
    const planets = others.map((n) => { const id = bodyOf(n) as Id; return { id, body: bodyOf(n), b: ball(id, (n === 'Jupiter' ? 0.36 : n === 'Saturnus' ? 0.28 : n === 'Venus' ? 0.18 : n === 'Mars' ? 0.15 : 0.12) * k), line: beam(0xffe2a8, 0.9) }; });
    orbit(Body.Earth, yearOf('Earth'));
    for (const p of planets) { orbit(p.body, yearOf(p.id)); named(p.b, p.id); }
    named(earth, 'Earth');
    if (moon) named(moon, 'Moon');
    const line = moon && beam(0xffffff, 0.9);
    return {
      aim, reach, turn: alongside(E, at[0]!), high: 0.86,
      move: (ms) => {
        const e = helio(Body.Earth, ms), t = MakeTime(new Date(ms));
        earth.put(e);
        earth.stand(t);
        for (const p of planets) {
          const to = helio(p.body, ms), d = to.clone().sub(e);
          p.b.put(to);
          p.line.between(e, e.clone().addScaledVector(d, 1.06));
        }
        if (moon) { const d = towards(Body.Moon, ms); moon.put(e.clone().addScaledVector(d, far)); moon.stand(t); line!.between(e, e.clone().addScaledVector(d, far * 2.35)); }
      }
    };
  }

  /** The earth overtakes a planet that is further out, and then the sun, the earth and the planet stand in one line. */
  function overtaking(): Act {
    const name = about[0]!, body = bodyOf(name), id = body as Id, there = helio(body, peak), r = there.length(), k = r / 12;
    ball('Sun', 0.62 * k);
    const earth = ball('Earth', 0.36 * k), p = ball(id, (name === 'Jupiter' ? 0.62 : name === 'Saturnus' ? 0.5 : 0.3) * k), line = beam(0xffe2a8), sunny = beam(0xffb457, 0.6);
    orbit(Body.Earth, yearOf('Earth'));
    orbit(body, yearOf(id));
    named(earth, 'Earth');
    named(p, id);
    const e = new V3(), say = label('', () => e.clone().lerp(p.group.position, 0.5));
    return {
      aim: there.clone().multiplyScalar(0.36), reach: r * 0.78, turn: alongside(new V3(), there), high: 0.95,
      move: (ms) => {
        e.copy(helio(Body.Earth, ms));
        const to = helio(body, ms);
        earth.put(e);
        p.put(to);
        line.between(e, to);
        sunny.between(new V3(), e);
        const close = Math.max(0, e.clone().normalize().dot(to.clone().normalize()));
        sunny.glow(close ** 60);
        say(`${Math.round((e.distanceTo(to) / AU) * (KM / 1e6)).toLocaleString('nl-NL')} miljoen km`);
      }
    };
  }

  /** A planet closer to the sun than we are. You turn along with the earth, so you see how far beside the sun it can get. */
  function beside(): Act {
    const name = about[0]!, body = bodyOf(name), id = body as Id;
    ball('Sun', 0.42);
    const earth = ball('Earth', 0.27), p = ball(id, name === 'Venus' ? 0.24 : 0.17), line = beam(0xffe2a8), sunny = beam(0xffb457, 0.7), at = new V3();
    orbit(Body.Earth, yearOf('Earth'));
    orbit(body, yearOf(id));
    named(earth, 'Earth');
    named(p, id);
    label('Zon', () => new V3(), 0.46);
    const say = label('', () => earth.group.position.clone().multiplyScalar(0.62));
    const turned = (ms: number) => { const e = helio(Body.Earth, ms); return Math.atan2(e.x, e.z) + (tall() ? 0.12 : 0.5); };
    return {
      aim: new V3(), reach: 5.5, turn: turned(peak), high: 0.92,
      move: (ms) => {
        const e = helio(Body.Earth, ms), to = helio(body, ms), d = to.clone().sub(e);
        earth.put(e);
        earth.stand(MakeTime(new Date(ms)));
        p.put(at.copy(to));
        line.between(e, e.clone().addScaledVector(d, 1.25));
        sunny.between(e, new V3());
        say(`${Math.round(d.angleTo(e.clone().negate()) / RAD)}°`);
      },
      follow: (ms) => ({ turn: turned(ms) })
    };
  }

  /** A year around the sun with a slanting axis, or on an orbit that is not quite round. */
  function year(): Act {
    const tilted = kind === 'season', size = tilted ? 0.62 : 0.4, sunny = ball('Sun', 0.8), earth = ball('Earth', size);
    const place = (ms: number) => { const v = helio(Body.Earth, ms), d = v.length() / AU; return tilted ? v : v.multiplyScalar(1 + (d - 1) * 14); };
    trail(Array.from({ length: 361 }, (_, i) => place(peak + ((i - 180) / 180) * 182.6 * DAY)));
    const there = place(peak), start = Math.atan2(there.x, there.z);
    if (tilted) {
      const axis = beam(0x9fd0ff, 0.9), ring = new THREE.Mesh(new THREE.TorusGeometry(Math.cos(52.1 * RAD) * 1.012, 0.007, 8, 96), new THREE.MeshBasicMaterial({ color: 0xffd98a }));
      // our own latitude: the part of it in the light is the length of the day
      ring.rotation.x = Math.PI / 2;
      ring.position.y = Math.sin(52.1 * RAD) * 1.012;
      earth.ball.add(ring);
      const north = new V3();
      home(earth);
      label('Noordpool', () => north, 0.05);
      const quarter = Math.PI / 2 + 0.5;
      return {
        aim: new V3(), reach: 5.9, turn: start + quarter, high: 0.3,
        move: (ms) => { const at = place(ms), t = MakeTime(new Date(ms)); earth.put(at); earth.stand(t); const pole = stand(new THREE.Object3D(), Body.Earth, t); north.copy(at).addScaledVector(pole, size * 1.7); axis.between(at.clone().addScaledVector(pole, -size * 1.7), north); },
        // you come close by at the moment itself, and see on which side the light falls
        follow: (ms) => { const u = Math.abs(ms - peak) / span, close = 1 - smooth(0.06, 0.42, u); return { aim: place(ms).multiplyScalar(close), reach: 5.9 + (1.7 - 5.9) * close }; }
      };
    }
    const line = beam(0xffe2a8), say = label('', () => earth.group.position.clone().multiplyScalar(0.55));
    named(earth, 'Earth');
    void sunny;
    return {
      aim: new V3(), reach: 6.6, turn: start + (tall() ? 0.3 : 1), high: 0.95,
      move: (ms) => { const at = place(ms); earth.put(at); earth.stand(MakeTime(new Date(ms))); line.between(new V3(), at); say(`${((helio(Body.Earth, ms).length() / AU) * (KM / 1e6)).toFixed(1).replace('.', ',')} miljoen km`); }
    };
  }

  /** The dust that a comet left along its way. Its path follows from the direction and the speed with which it reaches us. */
  function dust(): Act {
    const { shower } = happening, { ra, dec, speed } = shower!, perDay = 86_400 / KM, pull = 2.959e-4, top = peakAt();
    const E = fromVector(HelioVector(Body.Earth, new Date(top))), go = fromVector(HelioVector(Body.Earth, new Date(top + HOUR))).sub(E).multiplyScalar(24);
    const start = go.clone().addScaledVector(fromPlace(ra, dec, middle).normalize(), -Math.sqrt(speed ** 2 - 125) * perDay), path: THREE.Vector3[] = [];
    for (const way of [-1, 1]) {
      const at = E.clone(), v = start.clone().multiplyScalar(way), part: THREE.Vector3[] = [];
      const fall = () => at.clone().multiplyScalar(-pull / at.length() ** 3);
      let a = fall(), since = 0;
      for (let i = 0; i < 6000 && at.length() < 2.6; i++) {
        const dt = 0.25 * at.length() ** 1.5;
        v.addScaledVector(a, dt / 2);
        at.addScaledVector(v, dt);
        a = fall();
        v.addScaledVector(a, dt / 2);
        since += dt;
        if (since > 1.2) { part.push(at.clone().multiplyScalar(AU)); since = 0; }
      }
      if (way < 0) path.push(...part.reverse(), E.clone().multiplyScalar(AU)); else path.push(...part);
    }
    const many = 9000, along = new Float32Array(many), aside = new Float32Array(many * 3), at = new Float32Array(many * 3), wide = new Float32Array(many), tint = new Float32Array(many * 3);
    // always the same dust, so that it does not jump from one visit to the next
    let seed = 7;
    const random = () => { seed = (seed * 16_807) % 2_147_483_647; return seed / 2_147_483_647; }, normal = () => (random() + random() + random() + random() - 2) * 0.9;
    for (let i = 0; i < many; i++) { along[i] = random() * (path.length - 1); for (let j = 0; j < 3; j++) aside[i * 3 + j] = normal() * 0.21; wide[i] = 1.2 + random() ** 6 * 2.6; const f = 0.16 + random() * 0.34; tint.set([f, f * 0.9, f * 0.72], i * 3); }
    const g = new THREE.BufferGeometry(), spots = new THREE.BufferAttribute(at, 3);
    g.setAttribute('position', spots); g.setAttribute('tint', new THREE.BufferAttribute(tint, 3)); g.setAttribute('wide', new THREE.BufferAttribute(wide, 1));
    const cloud = new THREE.Points(g, dots);
    cloud.frustumCulled = false;
    scene.add(cloud);
    trail(path, 0xffe2a8, 0.16);
    ball('Sun', 0.4);
    const earth = ball('Earth', 0.26), here = E.clone().multiplyScalar(AU);
    orbit(Body.Earth, yearOf('Earth'));
    named(earth, 'Earth');
    const some = path[Math.round(path.length * 0.24)]!;
    label('Stofspoor', () => some, 0.2);
    // look from where the trail and the orbit of the earth can be told apart
    const side = Math.atan2(here.x, here.z);
    return {
      aim: here.clone().multiplyScalar(0.3), reach: 6.2, turn: side + 0.75, high: 0.62,
      move: (ms) => {
        earth.put(helio(Body.Earth, ms));
        earth.stand(MakeTime(new Date(ms)));
        const gone = ((ms - peak) / DAY) * 1.2;
        for (let i = 0; i < many; i++) { const a = (((along[i]! + gone) % (path.length - 1)) + path.length - 1) % (path.length - 1), n = Math.floor(a), f = a - n, p = path[n]!, q = path[n + 1]!; for (let j = 0; j < 3; j++) at[i * 3 + j] = p.getComponent(j) * (1 - f) + q.getComponent(j) * f + aside[i * 3 + j]!; }
        spots.needsUpdate = true;
      },
      follow: (ms) => { const close = 1 - smooth(0.08, 0.8, Math.abs(ms - peak) / span); return { aim: here.clone().multiplyScalar(0.3).lerp(helio(Body.Earth, ms), close * 0.9), reach: 6.2 + (2.1 - 6.2) * close }; }
    };
  }
  /** The middle of the dust itself, and not of the hours in which you can see it from here. */
  const peakAt = () => happening.peak;

  // ---------------------------------------------------------------- looking
  let act: Act;
  try {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    act = kind === 'lunar' || kind === 'solar' ? shadows() : kind === 'full' ? month() : kind === 'meeting' ? sights() : kind === 'opposition' ? overtaking() : kind === 'elongation' ? beside() : kind === 'shower' ? dust() : year();
    await Promise.all(waiting);
    signal.throwIfAborted();
  } catch (error) { release(); throw error; }

  let wish = peak - span, now = wish, zoom = 1, near = 1, rem = 16, touched = true;
  const own = { turn: 0, high: 0 }, eye = { turn: 0, high: 0 }, aim = act.aim.clone(), spot = new V3();
  let reach = act.reach, base = act.turn;
  function measure() {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    dots.uniforms.ratio!.value = ratio;
    camera.aspect = width / height;
    // the words stand below or beside it
    if (tall()) camera.setViewOffset(width, height, 0, height * 0.17, width, height); else camera.setViewOffset(width, height, -width * 0.16, height * 0.03, width, height);
    camera.updateProjectionMatrix();
    for (const l of labels) l.width = 0;
    touched = true;
  }
  const hands = handsOn(canvas, { touch: () => { touched = true; }, down: () => undefined, tap: () => undefined, zoom: (f) => { zoom = clamp(zoom * f, 0.35, 2.2); }, drag: (dx, dy) => { own.turn -= dx * 0.0062; own.high = clamp(own.high + dy * 0.005, -1.4 - act.high, 1.45 - act.high); } });

  function draw(dt: number, seconds: number) {
    const k = 1 - Math.exp(-dt * 11);
    now += (wish - now) * k;
    near += (zoom - near) * k;
    eye.turn += (own.turn - eye.turn) * k;
    eye.high += (own.high - eye.high) * k;
    act.move(now);
    const with_ = act.follow?.(now);
    aim.copy(with_?.aim ?? act.aim);
    reach = with_?.reach ?? act.reach;
    base = with_?.turn ?? act.turn;
    const far = (reach * near) / (TAN * Math.min(tall() ? 0.52 : 0.78, (width / height) * (tall() ? 0.94 : 0.6))), turn = base + eye.turn, high = act.high + eye.high, c = Math.cos(high);
    camera.position.set(Math.sin(turn) * c, Math.sin(high), Math.cos(turn) * c).multiplyScalar(far).add(aim);
    camera.near = far * 0.02;
    camera.lookAt(aim);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    dome.position.copy(camera.position);
    stars.position.copy(camera.position);
    for (const t of clocks) t.value = seconds;
    renderer.render(scene, camera);
    // the round window stands at the top right
    const taken: { x: number; y: number; w: number }[] = [], free = tall() ? { x: width - rem * 9.5, y: rem * 14 } : { x: width - rem * 13, y: rem * 17.5 };
    for (const l of labels) {
      l.width ||= l.e.offsetWidth;
      const at = l.at(), d = camera.position.distanceTo(at), s = spot.copy(at).project(camera), x0 = ((s.x + 1) * width) / 2, y = ((1 - s.y) * height) / 2 - rem * 0.45, off = l.beside ? (l.beside * height) / (d * TAN * 2) + 7 : -l.width / 2, x = l.beside && x0 + off + l.width > width - 6 ? x0 - off - l.width : clamp(x0 + off, 6, width - l.width - 6);
      const on = l.shown() && s.z < 1 && x0 > 0 && x0 < width && y > rem * 4.25 && y < height * (tall() ? 0.6 : 0.88) && !(x + l.width > free.x && y < free.y) && !(!tall() && x < rem * 25 && y > height * 0.3) && !taken.some((o) => x < o.x + o.w + 4 && o.x < x + l.width + 4 && Math.abs(o.y - y) < rem * 1.1);
      if (on) taken.push({ x, y, w: l.width });
      put(l.e, x, y, on);
    }
  }

  measure();
  renderer.compile(scene, camera);
  now = wish;
  draw(0, performance.now() / 1000);
  const watch = new ResizeObserver(measure);
  watch.observe(canvas);
  let frame = 0, last = performance.now(), slow = 0;
  function loop(ms: number) {
    frame = requestAnimationFrame(loop);
    const gap = ms - last;
    // nothing moves: a few pictures per second are enough for the surface of the sun
    const still = Math.abs(wish - now) < span * 1e-4 && !hands.busy() && Math.abs(own.turn - eye.turn) + Math.abs(own.high - eye.high) + Math.abs(zoom - near) < 1e-3 && !touched;
    if (still && gap < 60) return;
    last = ms;
    if (!still && gap < 250) {
      slow = gap > 24 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 20 && ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.8); slow = 0; measure(); }
    }
    touched = false;
    draw(Math.min(0.125, gap / 1000), ms / 1000);
  }
  frame = requestAnimationFrame(loop);

  return { show: (ms) => { wish = ms; }, stop: () => { cancelAnimationFrame(frame); watch.disconnect(); hands.stop(); release(); } };
}
