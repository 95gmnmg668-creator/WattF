import { bandOf } from '../../shared/bands.ts';
import { clock, euro } from '../../shared/format.ts';
import { localHour, startOfDay } from '../../shared/time.ts';
import type { PriceSlot, State } from '../../shared/types.ts';

export function Prices({ state }: { state: State }) {
  const { now, prices, money } = state, tomorrow = startOfDay(now, 1), current = prices.find((p) => now >= p.start && now < p.end);
  const amount = (n: number | null) => (n == null ? 'Onbekend' : euro(n));
  return (
    <div className="prices">
      <div className="money">
        <p>Vandaag tot nu{!money.measured && money.soFar != null && ', geschat'}<strong>{amount(money.soFar)}</strong></p>
        <p>Als je zo doorgaat<strong>{amount(money.today)}</strong></p>
        <p>Nu per kWh<strong>{amount(current?.buy ?? null)}</strong></p>
      </div>
      <Chart name="Vandaag" slots={prices.filter((p) => p.start < tomorrow)} now={now} tall />
      <Chart name="Morgen" slots={prices.filter((p) => p.start >= tomorrow)} now={now} />
    </div>
  );
}

function Chart({ name, slots, now, tall }: { name: string; slots: PriceSlot[]; now: number; tall?: boolean }) {
  if (!slots.length) return <div><p className="caption"><strong>{name}</strong> <span>geen prijzen beschikbaar</span></p></div>;
  const known = slots.every((s) => s.known), values = slots.map((s) => s.buy), height = tall ? 170 : 120, pad = 20;
  const top = Math.max(0.4, ...values), low = Math.min(0, ...values), unit = (height - pad) / (top - low);
  const hi = slots[values.indexOf(Math.max(...values))]!, lo = slots[values.indexOf(Math.min(...values))]!;
  const from = slots[0]!.start, span = slots.at(-1)!.end - from, zero = pad + top * unit, x = (ms: number) => ((ms - from) / span) * 100;
  const tag = (s: PriceSlot) => (s === hi || s === lo) && hi.buy !== lo.buy && Math.abs(now - (s.start + s.end) / 2) > 1.5 * 3_600_000;
  return (
    <div>
      <p className="caption"><strong>{name}</strong> <span>{known ? 'prijzen bekend' : slots.some((s) => s.known) ? 'deels schatting uit het weer' : 'schatting uit het weer'}</span></p>
      <div className={known ? 'chart' : 'chart guess'} style={{ height: `${height / 16}rem` }} role="img" aria-label={`${name}, prijs per kWh. Laagst ${euro(lo.buy)} om ${clock(lo.start)}, hoogst ${euro(hi.buy)} om ${clock(hi.start)}.`}>
        {slots.map((s) => {
          const band = bandOf(s.buy), y = pad + (top - Math.max(0, s.buy)) * unit;
          return (
            <div key={s.start} style={{ left: `${x(s.start)}%`, width: `${x(s.end) - x(s.start)}%` }}>
              <i className={s.known ? undefined : 'estimate'} style={{ top: `${y / 16}rem`, height: `${Math.max(2, Math.abs(s.buy) * unit) / 16}rem`, background: s.known ? band.color : undefined, borderColor: band.color, opacity: s.end <= now ? 0.35 : 1 }} />
              {tag(s) && <b style={{ top: `${(y - 19) / 16}rem` }}>{euro(s.buy)}</b>}
            </div>
          );
        })}
        <hr style={{ top: `${zero / 16}rem` }} />
        {now >= from && now < from + span && <em style={{ left: `${x(now)}%` }} />}
      </div>
      <div className="axis">{slots.filter((s) => localHour(s.start) % 6 === 0).map((s) => <span key={s.start} style={{ left: `${x(s.start)}%` }}>{clock(s.start)}</span>)}</div>
    </div>
  );
}
