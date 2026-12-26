import { useState } from 'react';
import { ago, at, capital, degrees, euro, moment } from '../../shared/format.ts';
import type { Boost, BoostOption, BoostState } from '../../shared/types.ts';
import type { BoostTap } from './api.ts';

const MAC = 'Je Mac moet dan wakker zijn, anders gaat het niet door.';

/** What happened to a boost that is over. */
export const outcomeOf = (b: Boost, now: number) => ({
  title: b.outcome === 'done' ? `Water verwarmd tot ${degrees(b.aim)}.` : b.outcome === 'stopped' ? 'Extra verwarmen is gestopt.' : 'De boiler is niet extra verwarmd.',
  text: b.reason ? `${b.reason}.` : b.outcome === 'done' ? `Begonnen om ${ago(b.started ?? b.at, now)}. De boiler staat weer op ${degrees(b.before!)}.` : b.before != null ? `De boiler staat weer op ${degrees(b.before)}.` : ''
});

/** With operating off WattF sends nothing, also not to set the boiler back. Someone has to know that it is still warmer. */
export const leftWarm = (b: Boost, target: number | undefined) => ({
  title: `De boiler ${target === 55 ? 'staat nog op 55 °C' : 'kan nog op 55 °C staan'}.`,
  text: `Bedienen staat uit, dus WattF zet hem niet terug${b.before == null ? '' : ` naar ${degrees(b.before)}`}. Doe dat in de Onecta-app, of zet Daikin bedienen weer aan.`
});

const goal = (aim: number, usual: number | undefined) => `Tot ${degrees(aim)}${usual == null || aim === usual ? '' : `, daarna terug naar ${degrees(usual)}`}`;

/** Heating the water once more, now or at an hour that someone picks. */
export function BoostPlan({ boost: { current, options, sleeps }, allowed, now, target, act }: { boost: BoostState; allowed: boolean; now: number; target: number | undefined; act: (tap: BoostTap) => Promise<void> }) {
  const [picked, setPicked] = useState<number | 'now' | null>(null), [busy, setBusy] = useState(false);
  const tap = async (t: BoostTap) => { setBusy(true); await act(t); setPicked(null); setBusy(false); };
  if (current && current.state !== 'ended') {
    const { state, aim, before, stuck, stopping } = current, back = degrees(before ?? target ?? 50), warm = leftWarm(current, target);
    const words = state === 'planned' ? { title: capital(`${at(current.at, now)} extra verwarmen`), text: `${goal(aim, before ?? target)}.` }
      : state === 'heating' && !stopping ? { title: `Verwarmt extra tot ${degrees(aim)}`, text: `Begonnen om ${ago(current.started!, now)}.${aim === before ? '' : ` Daarna gaat hij terug naar ${back}.`}` }
      : { title: `Gaat terug naar ${back}`, text: 'Dat kan een paar minuten duren.' };
    const alert = !allowed && state !== 'planned' ? `${warm.title} ${warm.text}`
      : stuck ? 'Terugzetten lukt nog niet. De boiler kan nog op 55 °C staan. WattF probeert het opnieuw.' : null;
    return (
      <div className="climate">
        <strong>{words.title}</strong>
        {alert ? <p role="alert">{alert}</p> : <p role="status">{words.text}{state === 'planned' && sleeps && ` ${MAC}`}</p>}
        {(state === 'planned' || (state === 'heating' && !stopping)) && allowed && <div className="sure"><button type="button" className="second" disabled={busy} onClick={() => void tap({ stop: current.id })}>{state === 'planned' ? 'Zeg af' : 'Stop'}</button></div>}
      </div>
    );
  }
  // a moment that passes while someone looks at it is gone. It never turns into beginning now
  const pick = (o: BoostOption) => (o.at <= now ? 'now' as const : o.at), index = picked == null ? -1 : options.findIndex((o) => pick(o) === picked), first = options[0], option = options[index], over = current && outcomeOf(current, now);
  if (!first && !over) return null;
  const when = (o: BoostOption) => (pick(o) === 'now' ? 'Nu' : capital(moment(o.at, now)));
  return (
    <div className="climate">
      {over && !option && <><strong>{over.title}</strong>{over.text && <p role={current.outcome === 'done' || current.outcome === 'stopped' ? 'status' : 'alert'}>{over.text}</p>}</>}
      {first && !option && <div className="sure"><button type="button" className="second" onClick={() => setPicked(pick(options[1] ?? first))}>Extra verwarmen</button></div>}
      {option && (
        <>
          <div className="line">
            <span>Wanneer</span>
            <div className="step">
              <button type="button" aria-label="Eerder" disabled={busy || index <= 0} onClick={() => setPicked(pick(options[index - 1]!))}>−</button>
              <output>{when(option)}</output>
              <button type="button" aria-label="Later" disabled={busy || index >= options.length - 1} onClick={() => setPicked(pick(options[index + 1]!))}>+</button>
            </div>
          </div>
          <p>{goal(option.aim, target)}. {option.starts ? `${option.gain >= 0.005 ? `Dat scheelt naar schatting ${euro(option.gain)}` : option.gain <= -0.005 ? `Dat kost naar schatting ${euro(-option.gain)} extra` : 'Dat maakt voor de kosten niets uit'}.` : 'Het water is dan waarschijnlijk nog te warm, zodat de warmtepomp niet begint.'}</p>
          {sleeps && pick(option) !== 'now' && <p>{MAC}</p>}
          <div className="sure">
            <button type="button" disabled={busy} onClick={() => void tap(pick(option) === 'now' ? { now: true } : { at: option.at })}>{pick(option) === 'now' ? 'Begin nu' : 'Plan in'}</button>
            <button type="button" className="second" disabled={busy} onClick={() => setPicked(null)}>Laat maar</button>
          </div>
        </>
      )}
    </div>
  );
}
