import { bandOf, type Band } from '../../shared/bands.ts';
import { localHour } from '../../shared/time.ts';
import type { State, WeatherHour } from '../../shared/types.ts';
import { clock, euro } from '../../shared/format.ts';

const INNER = 180, C = 270, HOURS = 12;

/** The same places as on an ordinary clock: 12 at the top, 3 on the right. */
const point = (hour: number, radius: number) => {
  const a = (hour * Math.PI) / 6;
  return `${(C + radius * Math.sin(a)).toFixed(2)} ${(C - radius * Math.cos(a)).toFixed(2)}`;
};

function ring(from: number, to: number, size: number): string {
  const a = from + 0.025, z = to - 0.025, outer = INNER + size, pieces = Math.ceil((to - from) / 3);
  // short pieces: a nearly complete circle drawn in one arc shifts through rounding
  const arc = (r: number, way: 0 | 1, x: number, y: number) => Array.from({ length: pieces }, (_, k) => `A${r} ${r} 0 0 ${way} ${point(x + ((y - x) * (k + 1)) / pieces, r)}`).join('');
  return `M${point(a, INNER)}L${point(a, outer)}${arc(outer, 1, a, z)}L${point(z, INNER)}${arc(INNER, 0, z, a)}Z`;
}

/** Joins hours in the same price band into one block. */
function blocks(slots: State['plan']['ring']) {
  const out: { band: Band; known: boolean; from: number; to: number }[] = [];
  for (const s of slots) {
    const band = bandOf(s.price), last = out.at(-1), from = localHour(s.start), length = (s.end - s.start) / 3_600_000;
    if (last && last.band === band && last.known === s.known) last.to += length;
    else out.push({ band, known: s.known, from, to: from + length });
  }
  return out;
}

function Weather({ weather }: { weather: WeatherHour }) {
  const { code, isDay } = weather, wet = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95, snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  if (code === 45 || code === 48) return <path d="M-18 -10h28M-10 0h28M-18 10h28" stroke="#fff" strokeWidth="5" strokeLinecap="round" />;
  if (code <= 1) return isDay ? <circle r="17" fill="#ffd23f" /> : <path d="M5 -17A17 17 0 1 0 17 5A14 14 0 0 1 5 -17Z" fill="#fff" />;
  return (
    <g transform={wet || snow ? 'translate(0 -6)' : undefined}>
      <path d="M-14 14a10 10 0 0 1-1-20 14 14 0 0 1 27-2 11 11 0 0 1 2 22z" fill="#fff" />
      {wet && <path d="M-8 20l-3 8M2 20l-3 8M12 20l-3 8" stroke="#fff" strokeWidth="3.500" strokeLinecap="round" />}
      {snow && <path d="M-9 24h.01M1 24h.01M11 24h.01" stroke="#fff" strokeWidth="6" strokeLinecap="round" />}
    </g>
  );
}

export function Dial({ state }: { state: State }) {
  const { money, plan, now, weather } = state, hour = localHour(now), current = plan.ring[0];
  // one turn of the clock; more would put two moments in the same place
  const turn = plan.ring.filter((s) => s.start < current!.start + HOURS * 3_600_000);
  const reach = INNER + (current ? bandOf(current.price).size : 6) + 8;
  const label = money.perHour == null ? 'Kosten nu' : money.exporting ? (money.perHour < -0.004 ? 'Je verdient nu' : money.perHour > 0.004 ? 'Je verliest nu' : 'Je stroom kost nu') : money.perHour < -0.004 ? 'Je verdient nu' : 'Je stroom kost nu';
  return (
    <svg className="dial" role="img" aria-label={`${label} ${money.perHour == null ? 'onbekend' : `${euro(Math.abs(money.perHour))} per uur`}. Het is ${clock(now)}. De ring toont de prijs in de komende 12 uur.`} viewBox="0 0 540 540">
      {/* keeps stars, rain and snow out of the clock, where they would look like hour marks */}
      <circle className="clear" cx={C} cy={C} r="262" />
      {weather && <g transform="translate(222 182)" fill="none"><Weather weather={weather} /></g>}
      <text x={weather ? 306 : 270} y="191" className="time">{clock(now)}</text>
      {blocks(turn).map((b) => <path key={b.from} d={ring(b.from, b.to, b.band.size)} fill={b.band.color} fillOpacity={b.known ? 1 : 0.4} data-band={b.band.name} />)}
      <g className="hand" transform={`rotate(${hour * 30} ${C} ${C})`}>
        <path d={`M270 98V${C - reach}`} className="gap" strokeWidth="11" /><path d={`M270 98V${C - reach}`} stroke="#fff" strokeWidth="3" />
      </g>
      <g className="hours">{Array.from({ length: HOURS }, (_, i) => {
        const hour = i + 1, [x, y] = point(hour, 246).split(' ');
        return hour % 3 ? <circle key={hour} cx={x} cy={y} r="2" /> : <text key={hour} x={x} y={Number(y) + 6}>{hour}</text>;
      })}</g>
      <text x="270" y="232">{label}</text>
      <text x="270" y={money.perHour == null ? 282 : 294} className={money.perHour == null ? 'amount unknown' : 'amount'}>{money.perHour == null ? 'Onbekend' : euro(Math.abs(money.perHour))}</text>
      {money.perHour != null && <text x="270" y="320">per uur</text>}
    </svg>
  );
}
