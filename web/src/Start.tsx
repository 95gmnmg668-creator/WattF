import { useEffect, useState } from 'react';
import { at, capital, clock, euro, list } from '../../shared/format.ts';
import { HOUR } from '../../shared/time.ts';
import type { Device, StartLook } from '../../shared/types.ts';
import { Stop, stops } from './Stop.tsx';
import { confirmStart, look } from './source.ts';

/** After this long someone has to look again before confirming. */
const FORGET = 3 * 60_000;
/** An estimate is not known to the minute. */
const QUARTER = HOUR / 4;
/** How long the outcome of the last start stays visible. */
const RECENT = 10 * 60_000;

/** The start button of the dishwasher: first shows what would start, and only a second tap starts it. */
export function Start({ device, now, full, refresh }: { device: Device; now: number; /** Clean dishes are still in it. That is only a warning: starting is always possible. */ full: boolean; refresh: () => void }) {
  const [shown, setShown] = useState<StartLook | null>(null), [picked, setPicked] = useState<string | null>(null), [busy, setBusy] = useState<'look' | 'start' | null>(null), [wrong, setWrong] = useState<string | null>(null);
  const { activity } = device.report, last = device.control?.last, recent = last?.action === 'start' && now - last.at < RECENT ? last : null;
  useEffect(() => {
    if (!shown) return;
    const forget = setTimeout(() => setShown(null), FORGET);
    return () => clearTimeout(forget);
  }, [shown]);

  const see = async () => {
    setBusy('look'); setWrong(null); setPicked(null);
    const found = await look(device.id);
    if (typeof found === 'string') { setWrong(found); setShown(null); } else setShown(found);
    setBusy(null);
  };
  const go = async (program: string, moment: number | null) => {
    setBusy('start'); setWrong(null);
    setWrong(await confirmStart(device.id, program, moment));
    setShown(null); setBusy(null);
    refresh();
  };

  if (busy !== 'start' && (activity === 'running' || activity === 'ready' || stops(last, now))) return <Stop key={activity === 'ready' ? 'waiting' : 'washing'} device={device} now={now} refresh={refresh} />;
  if (busy === 'start' || (recent && (recent.status === 'requested' || recent.status === 'sent') && now - recent.at < 2 * 60_000)) return <div className="start" role="status"><strong>De start is onderweg</strong><p>Even wachten tot de vaatwasser het bevestigt.</p></div>;
  if (shown && shown.obstacle == null) {
    const { programs, suggested, tonight, machine } = shown, find = (id: string | null) => programs.find((p) => p.id === id);
    const current = find(picked) ?? find(suggested)!, { id, name, extras, dry, hours, exact } = current, waiting = (picked == null && find(tonight)) || current, { later } = waiting;
    return (
      <div className="start" role="group" aria-label="Bevestig de start">
        <strong>{name}{extras.length > 0 && ` met ${list(extras)}`} starten?</strong>
        {full && <p role="alert">Let op: volgens WattF zit er nog schone vaat in.</p>}
        {machine && machine !== name && <p>Op de vaatwasser staat nu {machine}. WattF maakt er {name} van.</p>}
        {!dry && <p>Extra droog kan niet bij {name}.</p>}
        {hours != null && <p>Klaar rond {clock(exact ? now + hours * HOUR : Math.round((now + hours * HOUR) / QUARTER) * QUARTER)}{!exact && ', naar schatting'}.</p>}
        {programs.length > 1 && (
          <div className="programs" role="group" aria-label="Programma">
            {programs.map((p) => <button key={p.id} type="button" aria-pressed={p === current} onClick={() => setPicked(p.id)}>{p.name}</button>)}
          </div>
        )}
        <button type="button" onClick={() => void go(id, null)}>Start nu</button>
        {later && <button type="button" className="second" onClick={() => void go(waiting.id, later.at)}>{capital(at(later.at, now))}{waiting !== current && ` met ${list([waiting.name, ...waiting.extras])}`}, scheelt ±{'\u00a0'}{euro(later.gain)}</button>}
        <button type="button" className="second" onClick={() => setShown(null)}>Toch niet</button>
      </div>
    );
  }
  const ended = last?.action === 'stop' && last.status === 'confirmed' && now - last.at < RECENT ? last : null;
  const failed = recent && (recent.status === 'failed' || recent.status === 'expired') ? `Niet gelukt. ${recent.reason}` : null, trouble = shown?.obstacle ?? wrong ?? failed;
  return (
    <div className="start">
      {ended && !shown && <p role="status">{ended.washing ? `Gestopt om ${clock(ended.at)}. De vaat is nog niet schoon.` : 'De start is afgezegd.'}</p>}
      {trouble && <p role="alert">{trouble}</p>}
      <button type="button" disabled={!!busy} onClick={() => void see()}>{busy ? 'Even kijken' : shown ? 'Kijk opnieuw' : 'Start'}</button>
    </div>
  );
}
