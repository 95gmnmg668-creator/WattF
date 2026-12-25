import * as THREE from 'three';

/** The part of the drawing on the Nu screen that is taken along, in its own units, and where its horizon is. */
const LEFT = -900, TOP = 380, WIDE = 2600, HIGH = 720, HORIZON = { x: 50, y: 640 };
const KEPT = ['fill', 'stroke', 'stroke-width', 'opacity'] as const;

/** The landscape with the house as a picture, without what is really in the sky now. Null when the screen cannot do that; then there are only hills. */
export async function pictureOf(drawing: Element | null | undefined, unit: number): Promise<HTMLCanvasElement | null> {
  if (!drawing) return null;
  const copy = drawing.cloneNode(true) as SVGElement, from = [...drawing.querySelectorAll('*')], to = [...copy.querySelectorAll('*')];
  // the colours come from the style sheet of the page, which a loose picture does not know
  from.forEach((e, i) => { const look = getComputedStyle(e); for (const name of KEPT) to[i]!.setAttribute(name, look.getPropertyValue(name)); });
  for (const e of copy.querySelectorAll('.sun, .moon, .specks')) e.remove();
  const scale = Math.min(unit, 4096 / WIDE), width = Math.round(WIDE * scale), height = Math.round(HIGH * scale);
  for (const [name, value] of Object.entries({ xmlns: 'http://www.w3.org/2000/svg', viewBox: `${LEFT} ${TOP} ${WIDE} ${HIGH}`, width, height })) copy.setAttribute(name, String(value));
  try {
    const picture = new Image();
    await new Promise((done, failed) => { picture.onload = done; picture.onerror = failed; picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`; });
    const sheet = Object.assign(document.createElement('canvas'), { width, height });
    sheet.getContext('2d')!.drawImage(picture, 0, 0, width, height);
    return sheet;
  } catch { return null; }
}

/** The landscape, standing on the horizon in the drawing itself, so that it moves in step with the stars. */
export function houseOf(picture: HTMLCanvasElement) {
  const map = new THREE.CanvasTexture(picture);
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  const look = new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, seen: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    // towards the sides it becomes the hills around it
    fragmentShader: 'varying vec2 vUv;uniform sampler2D map;uniform float seen;void main(){vec4 c=texture2D(map,vUv);gl_FragColor=vec4(c.rgb,c.a*seen*smoothstep(0.,.12,vUv.x)*smoothstep(1.,.88,vUv.x));}'
  });
  let faded = 1;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), look), foot = new THREE.Vector3(), turn = new THREE.Quaternion();
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  return {
    mesh, map,
    /** Puts it exactly where it is on the Nu screen. `at` gives the place, seen from the eye, of a dot on the screen. */
    settle(drawn: DOMRect, at: (x: number, y: number) => THREE.Vector3) {
      const unit = drawn.width / 540, corner = (x: number, y: number) => at(drawn.left + x * unit, drawn.top + y * unit), points = mesh.geometry.attributes.position!;
      foot.copy(corner(HORIZON.x, HORIZON.y));
      [[LEFT, TOP], [LEFT + WIDE, TOP], [LEFT, TOP + HIGH], [LEFT + WIDE, TOP + HIGH]].forEach(([x, y], i) => { const p = corner(x!, y!).sub(foot); points.setXYZ(i, p.x, p.y, p.z); });
      points.needsUpdate = true;
    },
    /** Makes way when you look through it. */
    fade(to: number) { faded = to; },
    /** Sinks away below you, together with the horizon. */
    sink(out: number, side: THREE.Vector3) {
      turn.setFromAxisAngle(side, -out * 1.2);
      mesh.quaternion.copy(turn);
      mesh.position.copy(foot).applyQuaternion(turn);
      mesh.scale.setScalar(Math.max(0.05, (1 - out) ** 1.3));
      const t = Math.min(1, Math.max(0, (out - 0.25) / 0.45));
      look.uniforms.seen!.value = (1 - t * t * (3 - 2 * t)) * faded;
      mesh.visible = t < 1 && faded > 0.01;
    }
  };
}
