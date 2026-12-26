import { lookOutside, type Look, type Moment } from './Sky.tsx';

type Name = 'sky' | 'ground' | 'hill' | 'front' | 'side' | 'roof' | 'panel' | 'tree' | 'glass';
type Colors = Record<Name, string>;

const NAMES: Name[] = ['sky', 'ground', 'hill', 'front', 'side', 'roof', 'panel', 'tree', 'glass'];
const colors = (list: string): Colors => Object.fromEntries(list.split(' ').map((c, i) => [NAMES[i], `#${c}`])) as Colors;

const NIGHT = colors('161a26 0e1118 1b2132 46526a 353f54 262c3e 10131d 1a2530 1b2130');

/** The colours of the drawing for each look, first with the sun at the horizon and then with the sun at its highest. */
const LOOKS: Record<Look, [dim: Colors, noon: Colors]> = {
  night: [NIGHT, NIGHT],
  clear: [colors('1a4a70 12324a 1f5a78 dfe6e6 b9c8cd 8a4b3c 16324f 27695f 3b6a8a'), colors('2a6f9e 1d4f4c 3c8070 ffffff dfe8ea b8604a 1d4468 3f8f6c 6fa9cc')],
  partly: [colors('23455f 142f41 2b566c cbd5d8 a7b6bd 7c483c 172f45 2a5f58 3f6079'), colors('356a8e 1f4a49 437b72 f7fafa d3dde0 a95c49 20435f 3f836a 6c9ab8')],
  low: [colors('4a3f5e 1f1b2e 6d4a60 d8b9a6 9c8290 8a4540 2a2440 4a4a5c 5b5272'), colors('6a5c84 33304a 8c657c f3d3bb bfa0a8 a95a50 393358 5f6a78 8579a0')],
  cloudy: [colors('252e38 161d24 2d3945 8c969e 717c85 53403c 18212a 2b4240 3a4751'), colors('54687a 2c3d46 667983 eef2f4 c8d1d7 93655a 2e4152 5a7f74 8398a8')],
  fog: [colors('30363b 1d2225 3b4247 787f84 676d72 4e4543 252b2f 3d4745 434b50'), colors('626d75 3b464c 6d787f d3d9dc b4bcc1 8c7a74 48545d 748782 94a0a8')],
  rain: [colors('1f2b38 121b24 26343f 7b8893 63707c 4b3936 131d27 263c39 303e49'), colors('3f5468 22323d 566b79 c6d0d7 a2afb9 7d5650 243644 44695f 6a8092')],
  snow: [colors('2d3b47 18222c 4d5c69 98a3ac 7e8a95 cdd5da 25333f 455a5d 3f4d57'), colors('566c80 35495a 6b7a88 eaf0f4 c4d0d9 f6fafc 3b5163 7d999c 879cac')]
};

const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (from: string, to: string, share: number) => {
  const end = parse(to);
  return `#${parse(from).map((v, i) => Math.round(v + (end[i]! - v) * share).toString(16).padStart(2, '0')).join('')}`;
};

/** Contrast of white words on this colour, by the formula of WCAG. */
export function contrast(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => (v / 255 > 0.04045 ? ((v / 255 + 0.055) / 1.055) ** 2.4 : v / 255 / 12.92)) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** A cloud is lighter than the sky, but never so light that white words in front of it cannot be read. */
function cloud(sky: string, share: number) {
  for (let s = share; s > 0; s -= 0.01) if (contrast(mix(sky, '#ffffff', s)) >= READABLE) return mix(sky, '#ffffff', s);
  return sky;
}
export const READABLE = 4.5;

/** How much daylight there is by the height of the sun, from 0 at the horizon to 1 around noon. */
export const daylight = ({ weather, sun }: Moment) => (weather && !weather.isDay ? 0 : Math.min(1, 1.15 * Math.cos(Math.min(1, Math.abs(sun)) * (Math.PI / 2))));

/** The colours of sky, land and house for this moment. */
export function daylightColors(moment: Moment): Record<`--${Name | 'cloud' | 'near-cloud' | 'light'}`, string> {
  const look = lookOutside(moment), light = daylight(moment), [dim, noon] = LOOKS[look], open = look === 'clear' || look === 'partly' || look === 'low';
  const all = Object.fromEntries(NAMES.map((n) => [`--${n}`, mix(dim[n], noon[n], light)])) as Record<`--${Name}`, string>;
  return { ...all, '--cloud': cloud(all['--sky'], open ? 0.15 : 0.1), '--near-cloud': cloud(all['--sky'], open ? 0.24 : 0.17), '--light': light.toFixed(2) };
}
