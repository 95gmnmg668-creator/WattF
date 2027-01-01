import { useState } from 'react';
import { degrees } from '../../shared/format.ts';
import type { AircoMode, Command, Device, Fan } from '../../shared/types.ts';
import type { Wish } from './api.ts';
import { Choice } from './Choice.tsx';
import { going, Toggle } from './Toggle.tsx';

const KINDS: Partial<Record<Device['kind'], string>> = { airco: 'Temperatuur', heatpump: 'In huis', boiler: 'Water' };
const RESUMES: Record<AircoMode, string> = { heating: 'Gaat verwarmen', cooling: 'Gaat koelen', fanOnly: 'Gaat ventileren' };
/** What someone may ask of an air conditioner, in the order of the buttons. */
export const MODES: Record<AircoMode, string> = { heating: 'Verwarmen', cooling: 'Koelen', fanOnly: 'Ventileren' };
export const modesOf = ({ report }: Device) => (Object.keys(MODES) as AircoMode[]).filter((m) => (report.modes ? report.modes.includes(m) : m !== 'fanOnly'));
export const fanName = (fan: Fan) => (fan === 'auto' ? 'Auto' : fan === 'quiet' ? 'Stil' : String(fan));
/** Longer than WattF waits for Daikin. After that nothing follows any more, for example because WattF restarted. */
const PENDING = 3 * 60_000;
const FAILED = 5 * 60_000;

/** The command that Daikin has not confirmed yet. */
export const asks = (last: Command | null | undefined, now: number) => (last && (last.status === 'requested' || last.status === 'sent') && now - last.at < PENDING ? last : null);

/** A nervous second tap is not a wish to turn it off again. */
const CALM = 3_000;
/** Whether someone may turn it off although Daikin has not confirmed the command before it. That can take minutes, and nobody should be unable to stop it. */
export const stoppable = (pending: Command | null, now: number) => !!pending && pending.action !== 'off' && now - pending.at >= CALM;

/** Operates an air conditioner, the heating or the boiler. Until Daikin confirms it, what was asked stands here as something that is still going on. */
export function Climate({ device, now, mode, set }: { device: Device; now: number; /** What an air conditioner does once it is on. */ mode: AircoMode; set: (wish: Wish) => Promise<void> }) {
  const { report } = device, { range, target } = report, last = device.control?.last;
  const [draft, setDraft] = useState<number | null>(null), [sending, setSending] = useState<Wish | null>(null);
  const label = KINDS[device.kind], switches = device.kind === 'airco' && (report.activity === 'on' || report.activity === 'off');
  const pending = asks(last, now), busy = !!sending || !!pending, stops = !sending && stoppable(pending, now);
  const wish = sending ? ('on' in sending ? sending.on : null) : pending && pending.action !== 'set' ? pending.action === 'on' : null;
  const wrong = !busy && last && (last.status === 'failed' || last.status === 'expired') && now - last.at < FAILED ? last : null;
  if (!label || device.availability !== 'live' || (!switches && !wrong && (!range || target == null))) return null;

  const ask = async (wish: Wish) => { setSending(wish); await set(wish); setDraft(null); setSending(null); };
  const asked = sending ?? (pending && { ...(pending.mode && { mode: pending.mode }), ...(pending.fan != null && { fan: pending.fan }), ...(pending.purify != null && { purify: pending.purify }) }) ?? {}, on = report.activity === 'on';
  const turnsTo = 'mode' in asked ? asked.mode : undefined, does = turnsTo ?? (on && wish !== false ? report.mode : undefined), blows = 'fan' in asked ? asked.fan : report.fan?.now, cleans = 'purify' in asked ? asked.purify : null;
  const wanted = pending && pending.action === 'set' ? pending.value ?? target : draft ?? target;
  const move = (by: number) => {
    const next = Math.min(range!.max, Math.max(range!.min, wanted! + by));
    setDraft(next === target ? null : next);
  };
  return (
    <div className="climate">
      {switches && (
        <div className="line">
          <div><strong>{wish != null && wish !== on ? going(wish) : on ? 'Aan' : 'Uit'}</strong>{(wish ?? !on) && <span>{RESUMES[turnsTo ?? mode]}{wish == null && ' als je hem aanzet'}</span>}</div>
          <Toggle name={device.name} on={report.activity === 'on'} wish={wish} able={!busy || (on && stops)} stops={stops} tap={(on) => void ask(on ? { on, mode } : { on })} />
        </div>
      )}
      {switches && (
        <div className="set">
          <span>Stand</span>
          <Choice<AircoMode | undefined> name="Stand" able={!busy} value={does as AircoMode | undefined} pick={(to) => { if (to !== does) void ask({ on: true, mode: to! }); }} options={modesOf(device).map((m) => ({ value: m, label: MODES[m] }))} />
        </div>
      )}
      {range && target != null && wanted != null && (
        <>
          <div className="line">
            <span>{label}</span>
            <div className="step">
              <button type="button" aria-label="Lager" disabled={busy || wanted <= range.min} onClick={() => move(-range.step)}>−</button>
              <output data-draft={wanted !== target}>{degrees(wanted)}</output>
              <button type="button" aria-label="Hoger" disabled={busy || wanted >= range.max} onClick={() => move(range.step)}>+</button>
            </div>
          </div>
          {device.kind === 'boiler' && wanted <= range.min && <p>Lager kan niet via WattF, vanwege legionella.</p>}
          {device.kind === 'boiler' && wanted > 55 && <p>Boven 55 °C helpt het elektrische element mee. Dat kost meer stroom.</p>}
          {draft != null && !busy && (
            <div className="sure">
              <button type="button" onClick={() => void ask({ target: draft })}>Zet op {degrees(draft)}</button>
              <button type="button" className="second" onClick={() => setDraft(null)}>Laat op {degrees(target)}</button>
            </div>
          )}
        </>
      )}
      {switches && report.fan && (
        <div className="set">
          <span>Ventilator</span>
          <Choice<Fan | undefined> name="Ventilator" able={!busy} value={blows} pick={(fan) => { if (fan !== blows) void ask({ fan: fan! }); }} options={report.fan.can.map((f) => ({ value: f, label: fanName(f) }))} />
        </div>
      )}
      {switches && report.purifies != null && (
        <div className="line">
          <div><span className="name">Luchtzuivering</span>{!on && <span>Werkt alleen als de airco aanstaat</span>}</div>
          <Toggle name="Luchtzuivering" on={on && report.purifies} wish={cleans ?? null} able={!busy && on} tap={(purify) => void ask({ purify })} />
        </div>
      )}
      {busy && <p role="status">{pending ? 'Verstuurd. WattF wacht op bevestiging, dat kan twee minuten duren' : 'Bezig met versturen'}.</p>}
      {wrong && <p role="alert">Niet gelukt. {wrong.reason}.</p>}
    </div>
  );
}
