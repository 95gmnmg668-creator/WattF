import * as THREE from 'three';

const MAPS = import.meta.glob<string>('./maps/*.{jpg,webp,png}', { eager: true, query: '?url', import: 'default' });
/** The sharp ones are large, so only the planet in front of you gets them. */
const SHARPER = import.meta.glob<string>('./maps/fine/*.{jpg,webp}', { eager: true, query: '?url', import: 'default' });

/** One plain colour, for as long as the real picture has not come in. */
export function plain(r: number, g: number, b: number, a = 255) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** What can get the sharp maps. */
interface Sharp { id: string; sharp?: boolean | undefined; look: THREE.ShaderMaterial }

/** Brings in all pictures, and cleans them up again. */
export function album(renderer: THREE.WebGLRenderer, signal: AbortSignal) {
  const kept = new Set<THREE.Texture>();
  let turn: Promise<unknown> = Promise.resolve();
  function drop(t: THREE.Texture) { kept.delete(t); t.dispose(); }

  /**
   * Reads a picture beside the drawing, so the movement goes on meanwhile. Then it is handed to the graphics chip, one picture at a time,
   * and after that it does not have to stay in the ordinary memory. Null when nobody waits for it any more.
   */
  async function bring(url: string, { once = false, wanted, round = true }: { once?: boolean; wanted?: () => boolean; round?: boolean } = {}): Promise<THREE.Texture | null> {
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    const bitmap = await createImageBitmap(picture, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), t = new THREE.Texture(bitmap);
    t.flipY = false;
    if (round) { t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; }
    t.needsUpdate = true;
    // not two in the same frame
    if (!once) { const mine = turn.then(() => new Promise((next) => requestAnimationFrame(next))); turn = mine; await mine; }
    const goes = !signal.aborted && (wanted?.() ?? true);
    if (goes) { renderer.initTexture(t); kept.add(t); }
    bitmap.close();
    return goes ? t : null;
  }
  /** One of the ordinary maps. */
  const map = (name: string, how?: Parameters<typeof bring>[1]) => bring(MAPS[`./maps/${name}`]!, how);

  let sharpest: { of: Sharp; since: number; maps: THREE.Texture[] } | null = null;
  function blur() {
    if (!sharpest) return;
    const u = sharpest.of.look.uniforms;
    u.fine!.value = 0;
    u.sharp!.value = u.sharpRelief!.value = null;
    sharpest.maps.forEach(drop);
    sharpest = null;
  }
  /** One planet at a time has its sharp maps, so an ordinary tablet has room enough for them. */
  async function sharpen(of: Sharp) {
    if (sharpest?.of === of) return;
    blur();
    if (!of.sharp || renderer.capabilities.maxTextureSize < 4096) return;
    const mine: NonNullable<typeof sharpest> = { of, since: 0, maps: [] }, key = of.id.toLowerCase();
    sharpest = mine;
    try {
      for (const [name, uniform] of [[`${key}.webp`, 'sharp'], [`${key}-relief.jpg`, 'sharpRelief']] as const) {
        const url = SHARPER[`./maps/fine/${name}`];
        if (!url) { of.look.uniforms[uniform]!.value = of.look.uniforms.relief!.value; continue; }
        const t = await bring(url, { wanted: () => sharpest === mine });
        if (!t) return;
        mine.maps.push(t);
        of.look.uniforms[uniform]!.value = t;
      }
      mine.since = performance.now();
    } catch { /* then the ordinary maps stay */ }
  }

  return {
    bring, map, drop, blur, sharpen,
    /** Something made elsewhere that has to be cleaned up as well. */
    keep(t: THREE.Texture) { kept.add(t); },
    /** Which planet has the sharp maps now. */
    sharpest: () => sharpest?.of,
    /** Lets the sharp maps come up slowly. */
    fade() { if (sharpest?.since) { const t = Math.min(1, (performance.now() - sharpest.since) / 700); sharpest.of.look.uniforms.fine!.value = t * t * (3 - 2 * t); } },
    release() { blur(); for (const t of kept) t.dispose(); kept.clear(); }
  };
}
