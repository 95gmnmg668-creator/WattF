import type { Lamp } from './types.ts';

export interface Point { x: number; y: number }
/** One thing about how a lamp shines: brightness in percent, white from cold (153) to warm (500), or a colour. */
export type Look = { brightness: number } | { mirek: number } | { color: Point };

/** Which lamps can do this. */
export const can = (lamp: Lamp, look: Look) => ('brightness' in look ? lamp.brightness != null : 'mirek' in look ? !!lamp.white : !!lamp.color);

const linear = (v: number) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
/** The place of a screen colour in the colour space that lamps use. */
export function pointOf(hex: string): Point {
  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
  const x = 0.4124 * r + 0.3576 * g + 0.1805 * b, y = 0.2126 * r + 0.7152 * g + 0.0722 * b, z = 0.0193 * r + 0.1192 * g + 0.9505 * b, all = x + y + z;
  return { x: Math.round((x / all) * 10_000) / 10_000, y: Math.round((y / all) * 10_000) / 10_000 };
}

/** The other way around, at full brightness. Lamps can make colours that a screen cannot, so this only gives an idea. */
export function hexOf({ x, y }: Point): string {
  const X = x / (y || 1), Z = (1 - x - y) / (y || 1);
  const rgb = [3.2406 * X - 1.5372 - 0.4986 * Z, -0.9689 * X + 1.8758 + 0.0415 * Z, 0.0557 * X - 0.204 + 1.057 * Z].map((v) => Math.max(0, v)), top = Math.max(...rgb) || 1;
  return `#${rgb.map((v) => v / top).map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')).join('')}`;
}

/** White on a screen, from cold to warm. */
export const whiteHex = (mirek: number) => (mirek > 400 ? '#ffb35c' : mirek > 320 ? '#ffcf96' : mirek > 230 ? '#fff0d6' : '#dbe8ff');

const part = (v: number) => Math.round(255 * Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0');
const channels = (hex: string) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
const bright = (rgb: number[]) => 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;

/** More colours than this next to each other turn into a rainbow. */
const MOST = 6;

/** What the light of these lamps looks like on a card, with words on it that stay readable. null when nothing burns. */
export function glow(lamps: Lamp[]): { background: string; color: string; '--light': string } | null {
  const lit = lamps.filter((l) => l.on && l.reachable).flatMap((l) => (l.color && l.white?.mirek == null ? (l.color.along ?? [l.color.point]).map(hexOf) : [l.white?.mirek != null ? whiteHex(l.white.mirek) : '#ffdca8']));
  if (!lit.length) return null;
  const each = [...new Set(lit)], colors = each.length > MOST ? Array.from({ length: MOST }, (_, i) => each[Math.round((i * (each.length - 1)) / (MOST - 1))]!) : each, light = colors.every((c) => bright(channels(c)) > 0.3);
  // on anything darker the words are white, so every colour has to be dark enough for that. A pale one gets fuller too, or it would turn grey
  const shown = light ? colors : colors.map((c) => { if (bright(channels(c)) <= 0.17) return c; const { hue, full } = wheelOf(pointOf(c)), rgb = channels(hexAt(hue, full < 0.12 ? full : Math.max(full, 0.85))), less = Math.min(1, 0.17 / bright(rgb)); return `#${rgb.map((v) => part(v * less)).join('')}`; });
  const flow = (hexes: string[], way: string) => `linear-gradient(${way} in oklab, ${(hexes.length > 1 ? hexes : [hexes[0]!, hexes[0]!]).join(', ')})`;
  // a little darker at the bottom, so that the white of the slider shows on every colour
  return { background: `linear-gradient(transparent 50%, ${light ? 'rgb(70 40 0 / 0.3)' : 'rgb(0 0 0 / 0.3)'}), ${flow(shown, '100deg')}`, '--light': flow(colors, '90deg'), color: light ? '#16181d' : '#fff' };
}

/** Hue in degrees and saturation from 0 to 1, for a place on the colour wheel. */
export function wheelOf(point: Point): { hue: number; full: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hexOf(point).slice(i, i + 2), 16) / 255) as [number, number, number], top = Math.max(r, g, b), span = top - Math.min(r, g, b);
  const hue = !span ? 0 : top === r ? ((g - b) / span + 6) % 6 : top === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return { hue: hue * 60, full: top ? span / top : 0 };
}
/** The colour at that place. */
export function hexAt(hue: number, full: number): string {
  const at = (n: number) => { const k = (n + hue / 60) % 6; return 1 - full * Math.max(0, Math.min(k, 4 - k, 1)); };
  return `#${[5, 3, 1].map((n) => Math.round(at(n) * 255).toString(16).padStart(2, '0')).join('')}`;
}

const HUES = [[15, 'Rood'], [40, 'Oranje'], [70, 'Geel'], [160, 'Groen'], [200, 'Lichtblauw'], [255, 'Blauw'], [295, 'Paars'], [345, 'Roze'], [360, 'Rood']] as const;
/** A place on the wheel in words, for who cannot see it. */
export const colorName = (hue: number, full: number) => (full < 0.12 ? 'Wit' : HUES.find(([until]) => hue <= until)![1]);

export const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** The closest colour that a lamp can make, as the bridge picks it. */
export function reach(point: Point, gamut?: Point[]): Point {
  if (gamut?.length !== 3) return point;
  const side = (a: Point, b: Point) => (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
  const edges = gamut.map((a, i) => [a, gamut[(i + 1) % 3]!] as const), sides = edges.map(([a, b]) => side(a, b));
  if (sides.every((s) => s >= 0) || sides.every((s) => s <= 0)) return point;
  return edges.map(([a, b]) => {
    const long = (b.x - a.x) ** 2 + (b.y - a.y) ** 2, t = long ? Math.min(1, Math.max(0, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / long)) : 0;
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  }).sort((a, b) => apart(a, point) - apart(b, point))[0]!;
}

/** Whether the lamp now shines like this, as far as this lamp can. Bridges round what they are asked. */
export function shines(lamp: Lamp, look: Look): boolean {
  if (!lamp.on) return false;
  if ('brightness' in look) return lamp.brightness != null && Math.abs(lamp.brightness - Math.max(look.brightness, lamp.dimmest ?? 0)) <= 2;
  if ('mirek' in look) return lamp.white?.mirek != null && Math.abs(lamp.white.mirek - Math.min(lamp.white.warm, Math.max(lamp.white.cold, look.mirek))) <= 5;
  return !!lamp.color && lamp.white?.mirek == null && apart(lamp.color.point, reach(look.color, lamp.color.gamut)) <= 0.03;
}
