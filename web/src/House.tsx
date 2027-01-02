import { holidayAt } from '../../shared/holidays.ts';
import { burning } from '../../shared/lights.ts';
import { moonPhase } from '../../shared/moon.ts';
import { heavyGusts, rainOf, windOf } from '../../shared/outside.ts';
import { umbrella } from '../../shared/rain.ts';
import { localHour } from '../../shared/time.ts';
import type { State } from '../../shared/types.ts';
import { OnGround, OnHouse, Sleigh } from './Festive.tsx';
import { Moon } from './Moon.tsx';
import { lookOutside, momentAt, moonlight, starlight, sunlight, type Moment } from './Sky.tsx';
import { Specks } from './Specks.tsx';

/** A place on the roof: `along` the ridge and `down` to the gutter, both from 0 to 1. */
const roof = (along: number, down: number) => `${(10 + 150 * along + 62 * down).toFixed(1)} ${(478 + 100 * down).toFixed(1)}`;

const PANELS = [0, 1, 2, 3].flatMap((column) => [0, 1].map((row) => {
  const a = 0.2 + column * 0.17, d = 0.14 + row * 0.36;
  return `M${roof(a, d)}L${roof(a + 0.155, d)}L${roof(a + 0.155, d + 0.33)}L${roof(a, d + 0.33)}Z`;
})).join('');

/** Far away: smaller, and higher than the ground close by. */
const PLACE = 'translate(-12 611) scale(0.66) translate(0 -656)';

/** Goes around the clock instead of behind it: up on the left, over the 12, and down on the right behind the hills. */
function arc(height: number) {
  const a = (Math.min(1, Math.max(-1, height)) * Math.PI) / 2;
  return { x: 270 + 285 * Math.sign(a) * Math.sqrt(Math.abs(Math.sin(a))), y: 650 - 646 * Math.sqrt(Math.max(0, Math.cos(a))) };
}

/** A label on the clock, by its middle. All are equally high. */
export interface Bubble { x: number; y: number; width: number }

/** The nearest place on the way around the clock where a disc of this size, with its glow, is not behind a label. */
function besideLabels(height: number, size: number, labels: Bubble[]) {
  const free = ({ x, y }: { x: number; y: number }) => labels.every((l) => Math.hypot(Math.max(0, Math.abs(x - l.x) - l.width / 2 + 21), y - l.y) >= size + 21);
  const own = arc(height);
  if (Math.abs(height) >= 1) return own;
  for (let step = 0; step < 1; step += 0.004) for (const h of [height - step, height + step]) if (Math.abs(h) <= 1 && free(arc(h))) return arc(h);
  return own;
}

/** Where the sun and the moon stand, and how well each can be seen. */
export function lightsAt(moment: Moment, labels: Bubble[]) {
  return { sun: { ...besideLabels(moment.sun, 58, labels), ...sunlight(moment) }, moon: { ...besideLabels(moment.moon, 42, labels), ...moonlight(moment) } };
}

const move = ({ x, y }: { x: number; y: number }) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;

/** In the order in which they light up. */
const WINDOWS = [{ x: 96, y: 598, w: 36, h: 30 }, { x: 156, y: 598, w: 36, h: 30 }, { x: -32, y: 598, w: 40, h: 34 }, { x: -2, y: 530, w: 24, h: 26 }];

/** On the wall: next to the door and at the far corner. */
const LANTERNS = [{ x: 57, y: 596 }, { x: 202, y: 596 }];

/** A house in a landscape, drawn in the measures of the clock above it. Now, one window is lit for each room with the light on, and the lamps on the wall are the ones outside. */
export function House({ state, seen, labels }: { state: State; seen: number | null; labels: Bubble[] }) {
  const moment = momentAt(state, seen), look = lookOutside(moment), hour = localHour(moment.now);
  // only now: for a later hour the rain per five minutes is not known
  const walks = seen == null ? umbrella(state.outlook, state.rain, state.now) : null, blown = walks === 'blown';
  // an umbrella does not turn inside out between trees that stand still
  const falls = moment.weather && rainOf(moment.weather), blows = (moment.weather && (heavyGusts(moment.weather) ? 'storm' : windOf(moment.weather))) || (blown ? 'hard' : null), bent = blows ? (blows === 'hard' ? -7 : -13) : 0;
  const { sun, moon } = lightsAt(moment, labels), night = starlight(moment);
  // which lamps will be on later is not known, so then it is only a picture of an evening
  const now = burning(state.devices), lit = seen == null ? now.rooms : !moment.weather?.isDay && hour >= 12 && hour < 23 ? 2 : 0;
  const garden = now.outside && (seen == null || !moment.weather?.isDay);
  const feast = holidayAt(moment.date), dark = moment.weather ? !moment.weather.isDay : night > 0;
  return (
    <>
      <svg className="scene heaven" aria-hidden="true" viewBox="0 0 540 540"><Specks name="stars" opacity={night} /></svg>
      <svg className="scene" aria-hidden="true" viewBox="0 0 540 540">
        <radialGradient id="horizon"><stop stopColor="#e4f3f8" stopOpacity="0.55" /><stop offset="1" stopColor="#e4f3f8" stopOpacity="0" /></radialGradient>
        <linearGradient id="beam" x2="0" y2="1"><stop stopColor="#ffd98a" stopOpacity="0.75" /><stop offset="1" stopColor="#ffd98a" stopOpacity="0.15" /></linearGradient>
        <g className="sun" style={{ transform: move(sun), opacity: sun.glow }}>
          <circle r="56" opacity="0.12" /><circle r="40" opacity="0.2" /><circle r="26" opacity={sun.disc} />
        </g>
        <g className="moon" style={{ transform: move(moon), opacity: moon.glow }}>
          <circle r="40" opacity={0.03 + 0.1 * moonPhase(moment.date).lit} /><circle r="33" opacity={0.03 + 0.12 * moonPhase(moment.date).lit} /><g opacity={moon.disc}><Moon date={moment.date} r={26} /></g>
        </g>
        <Specks name="drizzle" opacity={falls === 'drizzle' ? 1 : 0} />
        <Specks name="rain" opacity={falls === 'rain' || falls === 'heavy' ? 1 : 0} />
        <Specks name="pour" opacity={falls === 'heavy' ? 1 : 0} />
        <Specks name="wind" opacity={blows ? 1 : 0} />
        <Specks name="storm" opacity={blows && blows !== 'hard' ? 1 : 0} />
        <Specks name="snow" opacity={look === 'snow' ? 1 : 0} />
        {feast === 'kerst' && <Sleigh />}
        <ellipse className="horizon" cx="285" cy="640" rx="345" ry="215" />
        {/* from far to near: a ridge, the hill with the house, and dark ground close by */}
        <path className="hill far" d="M-900 660V560Q-600 500 -330 566T150 560T560 548T1000 572T1700 540V660Z" />
        <path className="hill" d="M-900 660V630Q-420 588 40 604T640 628T1700 600V660Z" />
        {/* no stars through the house, which is drawn slightly transparent */}
        <path className="behind" transform={PLACE} d="M-45 656V570L10 478H160L222 578H212V656Z" />
        <g className="distant" transform={PLACE}>
          <g className="tree bends" style={{ transform: `rotate(${bent}deg)`, transformOrigin: '288px 660px' }}>
            <circle cx="262" cy="596" r="34" /><path d="M259 610h6v52h-6z" />
            <ellipse cx="312" cy="614" rx="15" ry="38" /><path d="M310 640h4v24h-4z" />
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
        </g>
        {/* not as hazy as the house itself: light carries further */}
        <g transform={PLACE}>
          {LANTERNS.map(({ x, y }) => (
            <g key={x} className={garden ? 'lantern lit' : 'lantern'} transform={`translate(${x} ${y})`}>
              <path className="beam" fill="url(#beam)" d="M-3 6H3L16 60H-16Z" /><ellipse className="beam" cy="61" rx="24" ry="4" />
              <path d="M-5 0L0 -6L5 0Z" /><path className="bulb" d="M-4 0H4V9H-4Z" />
            </g>
          ))}
        </g>
        {feast && <g className={dark ? 'festive dark' : 'festive'} transform={PLACE}><OnHouse feast={feast} /></g>}
        <g className="near">
          <g className="bends" style={{ transform: `rotate(${bent}deg)`, transformOrigin: '452px 655px' }}><circle cx="452" cy="576" r="40" /><path d="M448 590h8v70h-8z" /></g>
          <circle cx="398" cy="638" r="20" /><circle cx="372" cy="645" r="15" />
          <path d="M-900 640Q-420 668 -60 645T420 640T900 646T1700 630V1100H-900Z" />
          {feast && <g className={dark ? 'festive dark' : 'festive'}><OnGround feast={feast} /></g>}
          {walks && (
            // next to what stands there on a feast
            <g className="walker" transform={feast && feast !== 'sinterklaas' ? 'translate(208 640)' : 'translate(290 639)'}>
              {/* against the wind, so leaning into it while the umbrella goes the other way */}
              <g transform={blown ? 'rotate(9)' : undefined}>
                <path className="limbs" d="M-3 -22L-5 -11L-11 0M3 -22L7 -11L8 1M4 -43L10 -34L15 -40" />
                <path d="M-7 -46Q0 -52 7 -46L10 -19H-11Z" /><circle cx="1" cy="-56" r="6.5" />
                <g transform={blown ? 'rotate(-24 15 -38)' : undefined}>
                  {blown && <path className="umbrella" d="M-15 -98Q-9 -71 15 -69Q39 -71 45 -98Q38 -91 31 -95Q23 -87 15 -92Q7 -87 -1 -95Q-8 -91 -15 -98Z" />}
                  {blown && <path className="pole" d="M15 -69L-1 -95M15 -69L31 -95" />}
                  <path className="pole" d="M15 -37V-94" />
                  {!blown && <path className="umbrella" d="M-19 -66A34 25 0 0 1 49 -66Q40 -72 32 -66Q23 -72 15 -66Q7 -72 -2 -66Q-10 -72 -19 -66Z" />}
                </g>
              </g>
            </g>
          )}
        </g>
      </svg>
    </>
  );
}
