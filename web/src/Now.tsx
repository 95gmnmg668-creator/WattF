import { useState } from 'react';
import { BANDS, bandOf, colorOf } from '../../shared/bands.ts';
import { capital, clock, euro, list, moment } from '../../shared/format.ts';
import { HOUR, localDate } from '../../shared/time.ts';
import type { Plan, State } from '../../shared/types.ts';
import { Dial, type Seen } from './Dial.tsx';

const JOKES = ['Is het feest, en waarom zijn wij niet uitgenodigd?', 'De lampen vragen of ze ook even mogen gaan liggen.', 'Een vuurtoren doet het met minder.'];

const cost = (n: number) => (n < 0.005 ? 'Gratis' : euro(n));

/** Without a peak there is still a most expensive hour to look out for. */
function calmText({ ring }: Plan, now: number): string {
  const known = ring.filter((s) => s.known && s.start < now + 12 * HOUR), prices = known.map((s) => s.price), top = Math.max(...prices);
  if (top - Math.min(...prices) < 0.05) return 'Geen piek op komst';
  const at = known.find((s) => s.price === top)!;
  if (at.start <= now) return 'Geen piek, straks goedkoper';
  const when = moment(at.start, now);
  return `Geen piek, duurst ${/^\d/.test(when) ? 'om ' : ''}${when}`;
}

function peakText({ plan, now }: State): string {
  const { peak } = plan;
  if (!plan.ring.length) return 'Geen prijzen beschikbaar';
  if (!peak) return calmText(plan, now);
  const word = peak.top >= BANDS[2].to ? 'Zeer dure piek' : peak.top >= BANDS[1].to ? 'Dure piek' : 'Kleine piek';
  if (peak.active) return `${word} tot ${clock(peak.end)}`;
  const when = moment(peak.start, now);
  return `${word} ${/^\d/.test(when) ? 'om ' : ''}${when}`;
}

function advice({ plan }: State): string {
  if (!plan.ring.length) return 'Ik kan je nu geen advies geven.';
  if (plan.mood === 'wait') return `Wacht met je ${list(plan.group.names)}.`;
  if (plan.mood === 'use') return 'Zet nu alles aan. Je hebt zon over.';
  return bandOf(plan.ring[0]!.price) === BANDS[0] ? 'Je kunt nu alles aanzetten.' : 'Wachten scheelt nu weinig.';
}

function source(state: State): string {
  if (state.demo?.day) return 'Voorbeeldwoning, verzonnen prijzen';
  const prices = state.sources.find((s) => s.id === 'prices');
  const parts = [state.demo && 'Voorbeeldwoning', state.contract.dynamic && prices && (prices.ok ? `echte prijzen, ${state.contract.name}` : prices.at ? `prijzen van ${clock(prices.at)}` : 'prijzen niet opgehaald')];
  return state.demo || !prices?.ok ? capital(parts.filter(Boolean).join(', ')) : '';
}

/** A browser may refuse storage; the note then simply comes back after a reload. */
const storage = {
  read: () => { try { return localStorage.getItem('wattf-licht'); } catch { return null; } },
  write: (day: string) => { try { localStorage.setItem('wattf-licht', day); } catch { /* not kept */ } }
};

export function Now({ state, seen, see }: { state: State } & Seen) {
  const { plan, now, lights, money } = state, { group } = plan, today = localDate(now);
  const [closed, setClosed] = useState<string | null>(storage.read);
  const close = () => { storage.write(today); setClosed(today); };

  const price = plan.ring[0]?.price, rows = group.later == null || group.laterAt == null || price == null ? []
    : [{ label: 'Nu', cost: group.now, price }, { label: capital(moment(group.laterAt, now)), cost: group.later, price: group.laterPrice ?? price }];
  const most = Math.max(0.01, ...rows.map((r) => r.cost));
  const calm = price != null && bandOf(price) === BANDS[0], several = (lights?.names.length ?? 0) > 1;

  return (
    <div className="now">
      <Dial state={state} seen={seen} see={see} />
      <section className="advice">
        <p className="peak"><span style={{ background: plan.peak ? bandOf(plan.peak.top).color : plan.ring.length ? BANDS[0].color : '#747c8b' }} />{peakText(state)}</p>
        <h1>{advice(state)}</h1>
        {money.perHour == null && <p>De meter is niet bereikbaar, dus wat het nu kost weet ik niet.</p>}
        {rows.map((r) => (
          <div key={r.label} className="versus">
            <span>{r.label}</span><strong>{cost(r.cost)}</strong>
            <i style={{ width: `${Math.max(4, (Math.max(0, r.cost) / most) * 100)}%`, background: colorOf(r.price) }} />
          </div>
        ))}
        {lights && calm && closed !== today && (
          <div className="note">
            <strong>{list(lights.names)} {several ? 'hebben' : 'heeft'} het licht nog aan.</strong>
            <p>{plan.mood === 'use' ? 'Vandaag mag het. De zon betaalt.' : `Al ${lights.hours} uur. ${JOKES[lights.hours % JOKES.length]}`}</p>
            <button type="button" onClick={close}>{plan.mood === 'use' ? 'Mooi' : 'Regel ik'}</button>
          </div>
        )}
      </section>
      <p className="source">{source(state)}</p>
    </div>
  );
}
