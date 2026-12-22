import type { State } from '../../shared/types.ts';

const roomsLit = ({ devices }: State) => devices.filter((d) => d.kind === 'lights' && d.availability === 'live').flatMap((d) => d.report.rooms ?? []).filter((r) => r.on).length;

/** A place on the roof: `along` the ridge and `down` to the gutter, both from 0 to 1. */
const roof = (along: number, down: number) => `${(10 + 150 * along + 62 * down).toFixed(1)} ${(478 + 100 * down).toFixed(1)}`;

const PANELS = [0, 1, 2, 3].flatMap((column) => [0, 1].map((row) => {
  const a = 0.2 + column * 0.17, d = 0.14 + row * 0.36;
  return `M${roof(a, d)}L${roof(a + 0.155, d)}L${roof(a + 0.155, d + 0.33)}L${roof(a, d + 0.33)}Z`;
})).join('');

/** In the order in which they light up. */
const WINDOWS = [{ x: 96, y: 598, w: 36, h: 30 }, { x: 156, y: 598, w: 36, h: 30 }, { x: -32, y: 598, w: 40, h: 34 }, { x: -2, y: 530, w: 24, h: 26 }];

/** A house in a landscape, drawn in the measures of the clock above it. One window is lit for each room with the light on. */
export function House({ state, dark }: { state: State; dark: boolean }) {
  const lit = dark ? 0 : roomsLit(state);
  return (
    <svg className="scene" aria-hidden="true" viewBox="0 0 540 540">
      {/* keeps stars, rain and snow out of the clock, where they would look like hour marks */}
      <circle className="clear" cx="270" cy="270" r="262" />
      <path className="hill" d="M-900 655V600Q-560 520 -220 596T330 600T860 575T1700 600V655Z" />
      <g className="tree">
        <circle cx="-70" cy="642" r="20" /><circle cx="-94" cy="648" r="14" />
        <circle cx="478" cy="572" r="42" /><path d="M474.500 590h7v70h-7z" />
        <ellipse cx="548" cy="590" rx="20" ry="52" /><path d="M545.500 620h5v40h-5z" />
        <circle cx="424" cy="640" r="20" /><circle cx="398" cy="646" r="15" />
      </g>
      <path className="side" d="M112 450h20v40h-20z" />
      <path className="side" d="M65 570H212V656H65Z" />
      <path className="front" d="M-45 656V570L10 482L65 570V656Z" />
      <path className="roof" d={`M${roof(0, 0)}L${roof(1, 0)}L${roof(1, 1)}L${roof(0, 1)}Z`} />
      <path className="roof edge" d="M-54 578L10 478L72 578" />
      <path className="panel" d={PANELS} />
      <path className="door" d="M26 604h24v52h-24z" />
      {WINDOWS.map(({ x, y, w, h }, i) => (
        <g key={x} className={lit > i ? 'window lit' : 'window'}><rect x={x} y={y} width={w / 2 - 1.5} height={h} /><rect x={x + w / 2 + 1.5} y={y} width={w / 2 - 1.5} height={h} /></g>
      ))}
      <path className="ground" d="M-900 655H1700V1100H-900Z" />
    </svg>
  );
}
