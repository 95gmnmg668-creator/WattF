/** A place on the earth. */
export interface Point { lat: number; lon: number }
/** The part of the world that a map shows. The world is a square of 1 by 1, seen as on other web maps; `scale` is how many pixels it takes. */
export interface View { x: number; y: number; scale: number; width: number; height: number }
/** A line as x, y, x, y in pixels. */
export type Line = number[];
export type Ground = 'wood' | 'town' | 'water';
export type Way = 'motorway' | 'main' | 'road';
export interface Picture { ground: Record<Ground, Line[][]>; ways: Record<Way, Line[]>; names: { text: string; x: number; y: number; road: boolean }[] }
/** Where WattF drives: with `own` the road along the chosen points, with `seconds` what each mostly takes. */
export interface RoadMap { view: View; fast: { line: Line; seconds: number }; own: { line: Line; seconds: number } | null; picture: Picture | null }

/** More points than this nobody needs to tell one road from another. */
export const MOST_VIA = 3;
/** Room for the dots and the names at the edges. */
const EDGE = 32;
/** Closer than this there is nothing to choose. */
const CLOSEST = 256 * 2 ** 15;

const world = ({ lat, lon }: Point): [number, number] => {
  const s = Math.sin((lat * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
};
export const toPixel = (point: Point, { x, y, scale }: View): [number, number] => { const [wx, wy] = world(point); return [(wx - x) * scale, (wy - y) * scale]; };
export function toPoint([px, py]: [number, number], { x, y, scale }: View): Point {
  const wy = y + py / scale;
  return { lon: (x + px / scale) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * wy))) * 180) / Math.PI };
}

/** The closest view that holds all points. */
export function fit(points: Point[], width: number, height: number): View {
  const all = points.map(world);
  let [x0, y0, x1, y1] = [1, 1, 0, 0];
  for (const [x, y] of all) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const scale = Math.min(CLOSEST, (width - 2 * EDGE) / Math.max(x1 - x0, 1e-9), (height - 2 * EDGE) / Math.max(y1 - y0, 1e-9));
  return { x: (x0 + x1) / 2 - width / 2 / scale, y: (y0 + y1) / 2 - height / 2 / scale, scale, width, height };
}
export const shows = (view: View, points: Point[]) => points.every((p) => { const [x, y] = toPixel(p, view); return x >= 8 && y >= 8 && x <= view.width - 8 && y <= view.height - 8; });

/** The same line without points that nobody can see. */
export function thin(line: Line, least = 1): Line {
  const out = line.slice(0, 2).map(round);
  for (let i = 2; i < line.length; i += 2) {
    const last = i === line.length - 2;
    if (last || Math.hypot(line[i]! - out.at(-2)!, line[i + 1]! - out.at(-1)!) >= least) out.push(round(line[i]!), round(line[i + 1]!));
  }
  return out;
}
const round = (n: number) => Math.round(n * 10) / 10;

export const draw = (line: Line, closed = false) => { let d = ''; for (let i = 0; i < line.length; i += 2) d += `${i ? 'L' : 'M'}${line[i]} ${line[i + 1]}`; return closed ? `${d}Z` : d; };

/** The spot on a road that is nearest to a tap. null when no road is near. */
export function nearest(lines: Line[], [px, py]: [number, number], reach: number): [number, number] | null {
  let best: [number, number] | null = null, least = reach;
  for (const line of lines) for (let i = 2; i < line.length; i += 2) {
    const ax = line[i - 2]!, ay = line[i - 1]!, dx = line[i]! - ax, dy = line[i + 1]! - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1))), x = ax + t * dx, y = ay + t * dy, far = Math.hypot(px - x, py - y);
    if (far < least) { least = far; best = [x, y]; }
  }
  return best;
}

/** The points in the order in which someone passes them: the shortest way through all of them. */
export function inOrder<P extends Point>(from: Point, to: Point, via: P[]): P[] {
  const gap = (a: Point, b: Point) => { const [ax, ay] = world(a), [bx, by] = world(b); return Math.hypot(ax - bx, ay - by); };
  const orders = (rest: P[]): P[][] => (rest.length ? rest.flatMap((p, i) => orders(rest.toSpliced(i, 1)).map((o) => [p, ...o])) : [[]]);
  const length = (order: P[]) => [from, ...order, to].reduce((sum, p, i, all) => (i ? sum + gap(all[i - 1]!, p) : 0), 0);
  return orders(via).reduce((a, b) => (length(b) < length(a) ? b : a));
}
