import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { bandOf, colorOf, dearestOf, sizeOf } from '../../shared/bands.ts';
import { rainOf } from '../../shared/outside.ts';
import { HOUR, localHour } from '../../shared/time.ts';
import type { State, WeatherHour } from '../../shared/types.ts';
import { clock, dayOf, euro, watts } from '../../shared/format.ts';
import { useUpright } from './upright.ts';
import { House, lightsAt, type Bubble } from './House.tsx';
import { Moon } from './Moon.tsx';
import { coverOf, isWet, momentAt } from './Sky.tsx';

const INNER = 172, C = 270, HOURS = 12;
/** Use in watts that fills the inner ring; the same every day, so a longer line always means more. */
const FULL = 5000;

/** Below this many watts the panels do not count as giving anything. */
const SOME = 50;
const BLUE = '#7cc8ff', YELLOW = '#ffe27a';

/** The same places as on an ordinary clock: 12 at the top, 3 on the right. */
const spot = (hour: number, radius: number) => {
  const a = (hour * Math.PI) / 6;
  return { x: C + radius * Math.sin(a), y: C - radius * Math.cos(a) };
};
const point = (hour: number, radius: number) => {
  const { x, y } = spot(hour, radius);
  return `${x.toFixed(2)} ${y.toFixed(2)}`;
};

/** Space on both sides of an hour. */
const GAP = 0.02;

function ring(a: number, z: number, size: number): string {
  const outer = INNER + size, pieces = Math.ceil((z - a) / 3);
  // short pieces: a nearly complete circle drawn in one arc shifts through rounding
  const arc = (r: number, way: 0 | 1, x: number, y: number) => Array.from({ length: pieces }, (_, k) => `A${r} ${r} 0 0 ${way} ${point(x + ((y - x) * (k + 1)) / pieces, r)}`).join('');
  return `M${point(a, INNER)}L${point(a, outer)}${arc(outer, 1, a, z)}L${point(z, INNER)}${arc(INNER, 0, z, a)}Z`;
}

/** A thin line just outside the most expensive hours of the day, one for each row of hours. */
function crest(a: number, z: number, size: number): string {
  const r = INNER + size + 8, pieces = Math.ceil((z - a) / 3);
  return `M${point(a, r)}${Array.from({ length: pieces }, (_, k) => `A${r} ${r} 0 0 1 ${point(a + ((z - a) * (k + 1)) / pieces, r)}`).join('')}`;
}

function Weather({ weather, date }: { weather: WeatherHour; date: number }) {
  const { code, isDay } = weather, cover = coverOf(weather), wet = isWet(code), falls = rainOf(weather), snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  if (code === 45 || code === 48) return <path d="M-18 -10h28M-10 0h28M-18 10h28" stroke="#fff" strokeWidth="5" strokeLinecap="round" />;
  const light = (r: number) => (isDay ? <circle r={r} fill="#ffd23f" /> : <Moon date={date} r={r} />);
  if (cover < 0.15) return light(17);
  // the more cloud, the less is left of the sun or the moon
  if (cover < 0.85 && !wet && !snow) return <><g transform="translate(9 -9)">{light(14)}</g><path className="puff" transform={`translate(-5 6) scale(${(0.5 + cover * 0.4).toFixed(2)})`} d="M-14 14a10 10 0 0 1-1-20 14 14 0 0 1 27-2 11 11 0 0 1 2 22z" fill="#fff" /></>;
  return (
    <g transform={wet || snow ? 'translate(0 -6)' : undefined}>
      <path d="M-14 14a10 10 0 0 1-1-20 14 14 0 0 1 27-2 11 11 0 0 1 2 22z" fill="#fff" />
      {wet && <path d={falls === 'drizzle' ? 'M-9 22h.01M1 22h.01M11 22h.01' : falls === 'heavy' ? 'M-11 19l-4 11M-3 19l-4 11M5 19l-4 11M13 19l-4 11' : 'M-8 20l-3 8M2 20l-3 8M12 20l-3 8'} stroke="#fff" strokeWidth="3.500" strokeLinecap="round" />}
      {snow && <path d="M-9 24h.01M1 24h.01M11 24h.01" stroke="#fff" strokeWidth="6" strokeLinecap="round" />}
    </g>
  );
}

/** Sits on the tariff ring, so the ring says itself what it is about. */
const bubble = (at: number, text: string): Bubble & { text: string } => ({ ...spot(at, 246), width: Math.max(46, text.length * 12 + 20), text });

/** On a narrow screen the round buttons stand right next to the dial. There a label stays clear of them, and the price alone is enough. */
const beside = (b: ReturnType<typeof bubble>) => {
  if (b.x + b.width / 2 <= EDGE || b.y > 310) return b;
  const text = b.text.replace(/^nu (?=.)/, ''), width = Math.max(46, text.length * 12 + 20);
  return { ...b, text, width, x: Math.min(b.x, EDGE - width / 2) };
};
const EDGE = 526;

function Label({ x, y, width, text }: ReturnType<typeof bubble>) {
  return <g className="label" transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}><rect x={-width / 2} y="-21" width={width} height="42" rx="21" fill="#fff" /><text y="7">{text}</text></g>;
}

/** What an inner ring stands for: a word above the number, and a dot in the colour of the ring. */
function Key({ x, y, name, color, value }: { x: number; y: number; name: string; color: string; value: string | null }) {
  return <g className="key"><text x={x} y={y}>{name}</text><text x={x} y={y + 23} className="value">{value ? <><tspan className="dot" dy="-2" fill={color}>●</tspan><tspan dx="5" dy="2">{value}</tspan></> : 'onbekend'}</text></g>;
}

/** Start of the later hour someone is looking at, or null for now. */
export interface Seen { seen: number | null; see: (start: number | null) => void }

/** How long a chosen hour stays on screen after letting go. */
const LINGER = 4000;

/** What the amount in the middle means. */
export function caption(cost: number | null, exporting: boolean): string {
  if (cost != null && cost < -0.004) return 'Winst per uur';
  return cost != null && cost > 0.004 && exporting ? 'Verlies per uur' : 'Kosten per uur';
}

/** Follows a finger around the ring. Stops at now and at the last hour instead of jumping between them. */
function useTurn(slices: State['plan']['ring'], { seen, see }: Seen) {
  const timer = useRef<number | undefined>(undefined), at = useRef(0), first = slices[0];
  useEffect(() => () => { window.clearTimeout(timer.current); see(null); }, [see]);

  const hold = () => window.clearTimeout(timer.current);
  const release = () => { hold(); timer.current = window.setTimeout(() => see(null), LINGER); };
  const show = (hours: number) => {
    const ms = first!.start + Math.max(0, hours) * HOUR;
    see((slices.find((s) => ms < s.end) ?? slices.at(-1)!).start);
  };
  /** Hours after the start of the ring, from the direction seen from the middle. */
  const hoursAt = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const angle = Math.atan2(e.clientX - box.left - box.width / 2, box.top + box.height / 2 - e.clientY);
    return ((angle * 6) / Math.PI - localHour(first!.start) + 4 * HOURS) % HOURS;
  };
  const index = Math.max(0, slices.findIndex((s) => s.start === seen));

  return {
    index,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (!e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        hold();
        at.current = hoursAt(e);
        // on an hour that has passed: stay at now
        if (at.current >= slices.length) at.current -= HOURS;
        show(at.current);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const step = (hoursAt(e) - at.current) % HOURS;
        at.current += step > HOURS / 2 ? step - HOURS : step < -HOURS / 2 ? step + HOURS : step;
        show(at.current);
      },
      onLostPointerCapture: release,
      onKeyDown: (e: KeyboardEvent) => {
        const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        see(slices[Math.min(slices.length - 1, Math.max(0, index + step))]!.start);
        release();
      }
    }
  };
}

export function Dial({ state, seen, see }: { state: State } & Seen) {
  const { money, plan, now } = state, hour = localHour(now), current = plan.ring[0];
  // one turn of the clock; more would put two moments in the same place. The last hours keep theirs, so the ring runs on past now
  const turn = plan.ring.filter((s) => s.start < current!.start + (HOURS - state.past.length) * HOUR);
  const passed = [...state.past, ...(current ? [{ start: current.start, end: now, price: current.price }] : [])];
  const dearest = dearestOf(state.prices), crests: { from: number; to: number; size: number }[] = [];
  for (const s of turn) {
    if (!dearest.has(s.start)) continue;
    const start = Math.max(now, s.start), last = crests.at(-1);
    if (last?.to === start) { last.to = s.end; last.size = Math.max(last.size, sizeOf(s.price)); } else crests.push({ from: start, to: s.end, size: sizeOf(s.price) });
  }
  const { index, handlers } = useTurn(turn, { seen, see }), later = index > 0 ? turn[index]! : null;
  const weather = later ? state.outlook.find((w) => w.start === later.start) : state.weather;
  const cost = later ? later.cost : money.perHour, label = later ? caption(later.cost, later.exporting) : caption(cost, money.exporting);
  const time = later ? `${clock(later.start)} tot ${clock(later.end)}` : clock(now), amount = cost == null ? 'Onbekend' : euro(Math.abs(cost));
  const at = later ? later.start : now, tariff = state.prices.find((p) => at >= p.start && at < p.end);
  const rate = tariff && `${tariff.known ? '' : 'rond '}${euro(tariff.buy)} per kWh`;
  const upright = useUpright(), marks = [bubble(hour, rate && !later ? `nu ${euro(tariff.buy)}` : 'nu'), ...(rate && later ? [bubble(localHour(later.start) + 0.5, euro(tariff.buy))] : [])], labels = upright ? marks.map(beside) : marks;
  const lights = Object.values(lightsAt(momentAt(state, later ? seen : null), labels)).filter((l) => l.glow > 0);
  // unknown use stays unknown: an empty ring and the word, not zero
  // without a reading of the panels only what passes the meter is certain
  const inside = state.use != null || state.net == null, use = later ? later.use * 1000 : state.use ?? state.net;
  const filled = Math.min(100, Math.max(0.1, (Math.abs(use ?? 0) / FULL) * 100));
  const usage = use == null ? 'Verbruik onbekend' : `${inside ? 'Verbruik' : use < 0 ? 'Naar het net' : 'Van het net'} ${watts(Math.abs(use))}`;
  // what the panels give: only for now, and gone when they give nothing. SolarEdge tells it afterwards, so then it is about a while ago
  const panels = later ? undefined : state.devices.find((d) => d.kind === 'solar')?.report, sun = panels?.power && panels.power.value >= SOME ? panels.power.value : null;
  const sunny = sun == null ? '' : ` De zonnepanelen leveren ${panels!.upTo == null ? '' : 'rond '}${watts(sun)}.`, keyY = later ? 336 : 324, aside = sun == null ? 0 : 50;
  return (
    <div className="dial">
      <House state={state} seen={later ? seen : null} labels={labels} />
      <svg role="img" aria-label={`${label} ${amount.toLowerCase()}. ${rate ? `Het tarief is ${rate}. ` : ''}Het is ${dayOf(now)}, ${clock(now)}. ${usage}.${sunny} De buitenste ring toont het tarief in de komende ${turn.length} uur, de blauwe ${inside ? 'je verbruik' : 'wat er door de meter gaat'}${sun == null ? '' : ', de gele je zonnepanelen'}.${crests.length ? ` Het duurst van de dag: ${crests.map((c) => `${clock(c.from)} tot ${clock(c.to)}`).join(' en ')}.` : ''}`} viewBox="0 0 540 540">
        <circle className="shade" cx={C} cy={C} r="148" />
        {weather && <g className="outside" transform={later ? 'translate(192 189) scale(0.8)' : 'translate(224 185) scale(0.92)'} fill="none"><Weather weather={weather} date={momentAt(state, seen).date} /></g>}
        <text x={!weather ? 270 : later ? 289 : 306} y="195" className={later ? 'time span' : 'time'}>{time}</text>
        {passed.map((s) => {
          // the passed part of this hour touches the rest of it
          const start = localHour(s.start), to = start + (s.end - s.start) / HOUR - (s.start === current?.start ? 0 : GAP);
          return to > start + GAP && <path key={s.start} className="passed" d={ring(start + GAP, to, sizeOf(s.price))} fill={colorOf(s.price)} />;
        })}
        {turn.map((s) => {
          const start = localHour(s.start), from = start + Math.max(GAP, (now - s.start) / HOUR), to = start + (s.end - s.start) / HOUR - GAP;
          return to > from && <path key={s.start} d={ring(from, to, sizeOf(s.price))} fill={colorOf(s.price)} fillOpacity={s.known ? 1 : 0.4} opacity={later && s !== later ? 0.35 : 1} data-band={bandOf(s.price).name} data-size={sizeOf(s.price).toFixed(1)} />;
        })}
        {crests.map((c) => {
          const from = localHour(c.from), to = from + (c.to - c.from) / HOUR;
          return to - from > 0.1 && <path key={c.to} className="crest" d={crest(from + 0.04, to - 0.04, c.size)} />;
        })}
        <circle className="track" cx={C} cy={C} r="154" />
        {use != null && <circle className="use" cx={C} cy={C} r="154" stroke={BLUE} transform={`rotate(-90 ${C} ${C})`} pathLength={100} strokeDasharray={`${filled.toFixed(1)} 200`} />}
        {sun != null && <>
          <circle className="track sun" cx={C} cy={C} r="138" />
          <circle className="use sun" cx={C} cy={C} r="138" stroke={YELLOW} transform={`rotate(-90 ${C} ${C})`} pathLength={100} strokeDasharray={`${Math.min(100, (sun / FULL) * 100).toFixed(1)} 200`} />
        </>}
        <g className="hours">{Array.from({ length: HOURS }, (_, i) => {
          const mark = i + 1, { x, y } = spot(mark, 246), away = Math.abs(((hour - mark + 18) % HOURS) - 6);
          if (away < 0.8 || (later && Math.abs(((localHour(later.start) + 0.5 - mark + 30) % HOURS) - 6) < 0.8)) return null;
          // the sun or the moon stands in front of it
          if (lights.some((l) => Math.hypot(l.x - x, l.y - y) < 42)) return null;
          return mark % 3 ? <path key={mark} d={`M${point(mark, 240)}L${point(mark, 252)}`} /> : <text key={mark} x={x.toFixed(2)} y={(y + 6).toFixed(2)}>{mark}</text>;
        })}</g>
        <g className="hand">
          <path d={`M${point(hour, INNER - 1)}L${point(hour, 246)}`} stroke="#fff" strokeWidth="6" />
          {labels.map((l) => <Label key={l.text} {...l} />)}
        </g>
        <text x="270" y="229">{label}</text>
        <text x="270" y={cost == null ? 276 : 286} className={cost == null ? 'amount unknown' : 'amount'}>{amount}</text>
        {cost != null && later && <text x="270" y="312">geschat</text>}
        <Key x={C - aside} y={keyY} name={inside ? 'Verbruik' : 'Net'} color={BLUE} value={use == null ? null : watts(Math.abs(use))} />
        {sun != null && <Key x={C + aside} y={keyY} name="Zon" color={YELLOW} value={watts(sun)} />}
      </svg>
      {turn.length > 1 && (
        <>
          <div className="turn" role="slider" tabIndex={0} aria-label="Bekijk een later uur" aria-valuemin={0} aria-valuemax={turn.length - 1} aria-valuenow={index} aria-valuetext={`${later ? time : 'Nu'}, ${label.toLowerCase()} ${amount}`} {...handlers} />
          {/* lies on top of the middle, so the page still scrolls from there */}
          <div className="middle" />
        </>
      )}
    </div>
  );
}
