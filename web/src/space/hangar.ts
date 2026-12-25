import * as THREE from 'three';
import type { Craft } from './craft.ts';

const V3 = THREE.Vector3;
/** A packed model: everything in one mesh, with a number at each corner for the part it belongs to. */
interface Model {
  /** The sides are flat, so their direction follows from the picture itself. */
  flat: boolean;
  /** Colour, whether it is foil, and which piece of the skin: left, top, width and height. */
  parts: number[][];
  places: string; normals?: string; kinds: string; /** How open every corner lies to the sky, reckoned out beforehand. */ shade: string; wide: boolean; faces: string;
  uv?: number[]; map?: string;
}
const MODELS = import.meta.glob<{ default: Model }>('./craft/*.json'), SKINS = import.meta.glob<string>('./craft/*.webp', { eager: true, query: '?url', import: 'default' });

const VERTEX = `attribute float kind,shade;uniform vec4 looks[PARTS],cells[PARTS],area;varying vec2 at;varying vec3 n,p,own;varying float open;flat varying vec4 look,cell;
void main(){int i=int(kind+.5);look=looks[i];cell=cells[i];at=uv*area.zw+area.xy;own=position;open=shade;n=mat3(modelMatrix)*normal;vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const FRAGMENT = `uniform sampler2D skin;uniform float shown,wide;uniform vec3 light,towards,from;varying vec2 at;varying vec3 n,p,own;varying float open;flat varying vec4 look,cell;
void main(){
  vec3 eye=normalize(cameraPosition-p);
#ifdef FLAT
  vec3 m=normalize(cross(dFdx(p),dFdy(p)));if(dot(m,eye)<0.)m=-m;
#else
  vec3 m=normalize(n);if(dot(m,eye)<0.)m=-m;
#endif
  vec3 c=look.rgb;
#ifdef SKIN
  if(cell.z>0.){vec2 q=clamp(fract(at),.004,.996);c*=textureGrad(skin,cell.xy+q*cell.zw,dFdx(at)*cell.zw,dFdy(at)*cell.zw).rgb;}
#endif
  // what lies behind a shield or a dish gets no sunlight
  vec3 d=own-from;float deep=dot(d,towards),hidden=wide*(1.-smoothstep(-.05,-.01,deep))*(1.-smoothstep(wide*.94,wide*1.04,length(d-towards*deep)))/max(wide,.001);
  float lit=1.-.9*hidden,sun=max(dot(m,light),0.)*lit*(.55+.45*open),fill=(.35+.65*open)*(.4+.6*max(dot(m,eye),0.));
  float glow=max(dot(c.rg,vec2(.5)),0.),foil=look.a;
  float shine=pow(max(dot(reflect(-light,m),eye),0.),mix(28.,10.,foil))*lit,glint=pow(max(dot(m,normalize(eye+vec3(0.,.55,0.))),0.),16.);
  gl_FragColor=vec4((c*(sun*.88+fill*.86+.03)+mix(vec3(glow*.5),c,foil)*(shine*(.45+.5*foil)+glint*(.14+.4*foil)*open))*shown,1.);
}`;

/** A plain loop: more than ten times as fast as `Uint8Array.from`, and this happens during the flight. */
function bytes(text: string) {
  const s = atob(text), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

/** One spacecraft in its place. It is only fetched when you go there. */
export function parked(scene: THREE.Scene, { model: name, size, middle = [0, 0, 0], shield }: Craft, place: THREE.Vector3, stands: THREE.Quaternion) {
  const group = new THREE.Group(), sun = place.clone().negate().normalize();
  group.position.copy(place);
  group.visible = false;
  scene.add(group);
  let asked: Promise<THREE.Texture | null> | null = null, look: THREE.ShaderMaterial | null = null;
  async function make() {
    const url = SKINS[`./craft/${name}.webp`], [{ default: m }, skin] = await Promise.all([MODELS[`./craft/${name}.json`]!(), url ? new THREE.TextureLoader().loadAsync(url) : null]), g = new THREE.BufferGeometry();
    if (skin) { skin.flipY = false; skin.anisotropy = 8; }
    g.setAttribute('position', new THREE.BufferAttribute(new Int16Array(bytes(m.places)), 3, true));
    if (m.normals) g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(m.normals)), 3, true));
    if (m.map) g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(bytes(m.map)), 2, true));
    g.setAttribute('kind', new THREE.BufferAttribute(new Uint8Array(bytes(m.kinds)), 1));
    g.setAttribute('shade', new THREE.BufferAttribute(new Uint8Array(bytes(m.shade)), 1, true));
    g.setIndex(new THREE.BufferAttribute(m.wide ? new Uint32Array(bytes(m.faces)) : new Uint16Array(bytes(m.faces)), 1));
    const four = (v: number[]) => new THREE.Vector4(...(v as [number, number, number, number]));
    look = new THREE.ShaderMaterial({
      defines: { PARTS: m.parts.length, ...(m.flat ? { FLAT: '' } : {}), ...(skin ? { SKIN: '' } : {}) },
      uniforms: { skin: { value: skin }, looks: { value: m.parts.map((p) => four(p.slice(0, 4))) }, cells: { value: m.parts.map((p) => four(p.slice(4))) }, area: { value: four(m.uv ?? [0, 0, 0, 0]) }, light: { value: place.clone().negate().normalize() }, towards: { value: new V3(...(shield?.towards ?? [0, 1, 0])) }, from: { value: new V3(...(shield?.from ?? [0, 0, 0])) }, wide: { value: shield?.wide ?? 0 }, shown: { value: 0 } },
      vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(g, look);
    mesh.quaternion.copy(stands);
    mesh.scale.setScalar(size);
    mesh.position.set(...middle).multiplyScalar(-size).applyQuaternion(stands);
    group.add(mesh);
    return skin;
  }
  return {
    group,
    /** How much sunlight there is, from 0 in the shadow of a planet to 1. */
    sunlit(much: number) { (look?.uniforms.light!.value as THREE.Vector3 | undefined)?.copy(sun).multiplyScalar(much); },
    /** Fetches it. The skin has to be cleaned up later. */
    fetch: () => (asked ??= make().catch((e: unknown) => { asked = null; throw e; })),
    /** Comes out of the dark when it is there. Once gone its skin leaves the graphics memory, and three.js puts it back by itself. */
    move(dt: number, here: boolean) { const u = look?.uniforms.shown; if (u) u.value += ((here ? 1 : 0) - u.value) * (1 - Math.exp(-dt * 3)); const was = group.visible; group.visible = !!u && u.value > 0.004; if (was && !group.visible) (look!.uniforms.skin!.value as THREE.Texture | null)?.dispose(); }
  };
}

/** Turns a model so that its direction `a` becomes `A`, and `b` as much as possible `B`. */
export function turned(a: [number, number, number], A: THREE.Vector3, b: [number, number, number], B: THREE.Vector3) {
  const frame = (x: THREE.Vector3, y: THREE.Vector3) => { const p = x.clone().normalize(), r = new V3().crossVectors(p, y).normalize(); return new THREE.Matrix4().makeBasis(p, new V3().crossVectors(r, p), r); };
  return new THREE.Quaternion().setFromRotationMatrix(frame(A, B).multiply(frame(new V3(...a), new V3(...b)).transpose()));
}
