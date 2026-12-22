import { useState, type PointerEvent } from 'react';
import { colorOf } from '../../shared/bands.ts';
import { clock, euro } from '../../shared/format.ts';
import { localDate, localHour, startOfDay } from '../../shared/time.ts';
import type { PriceSlot, State } from '../../shared/types.ts';

export function Prices({ state }: { state: State }) {
  const { now, prices, money } = state, tomorrow = startOfDay(now, 1), current = prices.find((p) => now >= p.start && now < p.end);
  const amount = (n: number | null) => (n == null ? 'Onbekend' : euro(n));
  const real = !state.demo?.day && state.sources.some((s) => s.id === 'prices' && s.ok);
  const origin = !state.contract.dynamic ? state.contract.name : state.demo?.day ? 'verzonnen tarieven' : real ? `${state.contract.name}, echt` : state.contract.name;
  return (
    <div className="prices">
      <div className="money">
        <p>Vandaag tot nu{!money.measured && money.soFar != null && ', geschat'}<strong>{amount(money.soFar)}</strong></p>
        <p>Als je zo doorgaat<strong>{amount(money.today)}</strong></p>
        <p>Nu per kWh<strong>{amount(current?.buy ?? null)}</strong></p>
      </div>
      {state.saved && <Saved saved={state.saved} now={now} demo={!!state.demo} />}
      <Chart name="Vandaag" slots={prices.filter((p) => p.start < tomorrow)} now={now} origin={origin} tall />
      <Chart name="Morgen" slots={prices.filter((p) => p.start >= tomorrow)} now={now} origin={origin} />
    </div>
  );
}

const since = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', day: 'numeric', month: 'long' });

function Saved({ saved, now, demo }: { saved: NonNullable<State['saved']>; now: number; demo: boolean }) {
  const whole = localDate(saved.since).endsWith('-01'), amount = (n: number) => (n < 0.005 ? 'Nog niets' : euro(n));
  return (
    <section className="money saved" aria-label="Bespaard">
      <p>Vandaag bespaard<strong>{amount(saved.today)}</strong></p>
      <p>{whole || saved.since >= startOfDay(now) ? 'Deze maand' : `Sinds ${since.format(saved.since)}`}<strong>{amount(saved.month)}</strong></p>
      <p className="how">Schatting: wat je minder betaalt door een tip te volgen dan door meteen te starten.{demo && ' Dit huishouden is verzonnen.'}</p>
    </section>
  );
}

function Chart({ name, slots, now, origin, tall }: { name: string; slots: PriceSlot[]; now: number; origin: string; tall?: boolean }) {
  const [touched, setTouched] = useState<number | null>(null);
  if (!slots.length) return <div><p className="caption"><strong>{name}</strong> <span>geen prijzen beschikbaar</span></p></div>;
  const known = slots.every((s) => s.known), values = slots.map((s) => s.buy), height = tall ? 170 : 120, pad = 20;
  const top = Math.max(0.4, ...values), low = Math.min(0, ...values), unit = (height - pad) / (top - low);
  const hi = slots[values.indexOf(Math.max(...values))]!, lo = slots[values.indexOf(Math.min(...values))]!;
  const from = slots[0]!.start, span = slots.at(-1)!.end - from, zero = pad + top * unit, x = (ms: number) => ((ms - from) / span) * 100;
  const tag = (s: PriceSlot) => (s === hi || s === lo) && hi.buy !== lo.buy && Math.abs(now - (s.start + s.end) / 2) > 1.5 * 3_600_000;
  // the hour under the finger, or else the current one
  const shown = slots.find((s) => s.start === touched) ?? slots.find((s) => now >= s.start && now < s.end);
  const touch = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), at = from + ((e.clientX - box.left) / box.width) * span;
    setTouched((slots.find((s) => at < s.end) ?? slots.at(-1)!).start);
  };
  return (
    <div>
      <p className="caption">
        <strong>{name}</strong> <span>{known ? origin : slots.some((s) => s.known) ? 'deels schatting uit het weer' : 'schatting uit het weer'}</span>
        {shown && <output>{clock(shown.start)} <strong>{euro(shown.buy)}</strong></output>}
      </p>
      <div className={known ? 'chart' : 'chart guess'} style={{ height: `${height / 16}rem` }} role="img" aria-label={`${name}, prijs per kWh. Laagst ${euro(lo.buy)} om ${clock(lo.start)}, hoogst ${euro(hi.buy)} om ${clock(hi.start)}.`} onPointerDown={touch} onPointerMove={touch}>
        {slots.map((s) => {
          const color = colorOf(s.buy), y = pad + (top - Math.max(0, s.buy)) * unit;
          return (
            <div key={s.start} className={s.start === touched ? 'on' : undefined} style={{ left: `${x(s.start)}%`, width: `${x(s.end) - x(s.start)}%` }}>
              <i className={s.known ? undefined : 'estimate'} style={{ top: `${y / 16}rem`, height: `${Math.max(2, Math.abs(s.buy) * unit) / 16}rem`, background: s.known ? color : undefined, borderColor: color, opacity: s.end <= now ? 0.35 : 1 }} />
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
