import { VectorTile } from '@mapbox/vector-tile';
import * as pbf from 'pbf';
import { thin, type Ground, type Line, type Picture, type View, type Way } from '../../shared/map.ts';

const PDOK = 'https://api.pdok.nl', TILES = '/kadaster/brt-achtergrondkaart/ogc/v1/tiles/WebMercatorQuad';
/** So many tiles at most in one map: more only adds streets that are too small to see. */
const MOST = 20, DEEPEST = 15, KEEP = 60;
const kept = new Map<string, Uint8Array>();

async function tile(z: number, x: number, y: number, base: string): Promise<Uint8Array> {
  const path = `/${z}/${y}/${x}`, had = kept.get(base + path);
  if (had) return had;
  const res = await fetch(`${base}${TILES}${path}?f=mvt`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${new URL(base).host} gaf status ${res.status}`);
  // outside the Netherlands there is nothing to draw
  const data = new Uint8Array(await res.arrayBuffer());
  kept.set(base + path, data);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return data;
}

const groundOf = (layer: string, what: string): Ground | null => (layer === 'waterdeelvlak' ? 'water' : what.startsWith('bos') ? 'wood' : what === 'bebouwd gebied' ? 'town' : null);
const wayOf = (what: string): Way | null => (what.startsWith('autosnelweg') ? 'motorway' : what.startsWith('hoofdweg') ? 'main' : /^(regionale weg|lokale weg|straat)/.test(what) ? 'road' : null);

/** The tiles that cover a view, as detailed as fits. */
export function tilesFor({ x, y, scale, width, height }: View): { z: number; list: [number, number][] } {
  for (let z = Math.min(DEEPEST, Math.ceil(Math.log2(scale / 128))); ; z--) {
    const n = 2 ** z, [x0, y0, x1, y1] = [x, y, x + width / scale, y + height / scale].map((v) => Math.max(0, Math.min(n - 1, Math.floor(v * n)))) as [number, number, number, number];
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= MOST || z <= 0) return { z, list: Array.from({ length: x1 - x0 + 1 }, (_, i) => Array.from({ length: y1 - y0 + 1 }, (_, j) => [x0 + i, y0 + j] as [number, number])).flat() };
  }
}

/** Water, woods, towns and roads of the Kadaster, as lines in the pixels of the view. */
export async function fetchPicture(view: View, base = PDOK): Promise<Picture> {
  const { z, list } = tilesFor(view), n = 2 ** z, { width, height } = view;
  const picture: Picture = { ground: { wood: [], town: [], water: [] }, ways: { motorway: [], main: [], road: [] }, names: [] };
  const names: (Picture['names'][number] & { size: number })[] = [];
  const all = await Promise.all(list.map(async ([x, y]) => ({ x, y, data: await tile(z, x, y, base) })));
  for (const { x, y, data } of all) {
    if (!data.length) continue;
    const { layers } = new VectorTile(new pbf.PbfReader(data));
    for (const name of ['terreinvlak', 'waterdeelvlak', 'wegdeellijn', 'annotaties']) {
      const layer = layers[name];
      for (let i = 0; layer && i < layer.length; i++) {
        const feature = layer.feature(i), what = String(feature.properties.vistext ?? ''), ground = name.endsWith('vlak') ? groundOf(name, what) : null, way = name === 'wegdeellijn' ? wayOf(what) : null;
        const town = what.startsWith('plaatsnamen'), road = what === 'A-wegnummers' || what === 'N-wegnummers';
        if (!ground && !way && !(name === 'annotaties' && (town || road))) continue;
        const at = ({ x: px, y: py }: { x: number; y: number }) => [((x + px / layer.extent) / n - view.x) * view.scale, ((y + py / layer.extent) / n - view.y) * view.scale] as [number, number];
        const lines: Line[] = feature.loadGeometry().map((ring) => ring.flatMap(at));
        if (ground) {
          const rings = lines.filter((l) => inside(l, width, height, 4)).map((l) => thin(l.map((v, k) => (k % 2 ? clamp(v, height) : clamp(v, width))), 1.5)).filter((l) => l.length > 6);
          if (rings.length) picture.ground[ground].push(rings);
        } else if (way) {
          for (const l of lines) if (inside(l, width, height, 0)) picture.ways[way].push(thin(l));
        } else {
          const [px, py] = lines[0] as [number, number], text = String(feature.properties.label ?? '');
          if (text && px > 0 && py > 12 && px < width && py < height - 4) names.push({ text, x: Math.round(px), y: Math.round(py), road, size: Number(feature.properties.size ?? 0) });
        }
      }
    }
  }
  // big towns first, and no name on top of another
  const taken: [number, number, number, number][] = [];
  for (const { text, x, y, road } of names.sort((a, b) => b.size - a.size)) {
    const half = text.length * 4 + 8, box: typeof taken[number] = [x - half, y - 18, x + half, y + 8];
    if (box[0] < 0 || box[2] > width || picture.names.some((o) => o.text === text && !road) || taken.some((t) => box[0] < t[2] && t[0] < box[2] && box[1] < t[3] && t[1] < box[3])) continue;
    taken.push(box);
    picture.names.push({ text, x, y, road });
  }
  return picture;
}

/** What lies far outside the view only makes the answer longer. */
const clamp = (v: number, most: number) => Math.max(-40, Math.min(most + 40, v));

/** Whether a line touches the view and is big enough to see. */
function inside(line: Line, width: number, height: number, least: number): boolean {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < line.length; i += 2) { x0 = Math.min(x0, line[i]!); x1 = Math.max(x1, line[i]!); y0 = Math.min(y0, line[i + 1]!); y1 = Math.max(y1, line[i + 1]!); }
  return x1 >= 0 && y1 >= 0 && x0 <= width && y0 <= height && Math.max(x1 - x0, y1 - y0) >= least;
}
