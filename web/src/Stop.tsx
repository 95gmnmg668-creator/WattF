import { useEffect, useState } from 'react';
import { at, clock } from '../../shared/format.ts';
import type { Command, Device } from '../../shared/types.ts';
import { confirmStop } from './source.ts';

const MINUTE = 60_000;
/** After this long someone has to tap again before confirming. */
const FORGET = 3 * MINUTE;
/** Pumping the water out takes about a minute, and WattF looks for two. */
const PATIENCE = 3 * MINUTE;

/** A stop is on its way and the machine has not confirmed it yet. */
export const stops = (last: Command | null | undefined, now: number) => last?.action === 'stop' && (last.status === 'requested' || last.status === 'sent') && now - last.at < PATIENCE;

const left = (minutes: number) => { const h = Math.floor(minutes / 60), m = minutes % 60; return [h && `${h} uur`, m && `${m} ${m === 1 ? 'minuut' : 'minuten'}`].filter(Boolean).join(' en '); };

/** Stops the program, or takes back a start that still waits. The first tap only asks. */
export function Stop({ device, now, refresh }: { device: Device; now: number; refresh: () => void }) {
  const [asked, setAsked] = useState(false), [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null);
  const { report: { activity, program, startsAt, minutesLeft }, control } = device, last = control?.last, washing = activity !== 'ready';
  useEffect(() => {
    if (!asked) return;
    const forget = setTimeout(() => setAsked(false), FORGET);
    return () => clearTimeout(forget);
  }, [asked]);

  const go = async () => {
    setBusy(true); setWrong(null);
    setWrong(await confirmStop(device.id, washing));
    setAsked(false); setBusy(false);
    refresh();
  };

  const sent = stops(last, now);
  if (busy || sent) {
    const wash = sent ? last!.washing : washing;
    return <div className="start" role="status"><strong>{wash ? 'De vaatwasser stopt' : 'De start wordt afgezegd'}</strong><p>{wash ? 'Het water wordt eerst weggepompt. Dat duurt ongeveer een minuut.' : 'Even wachten tot de vaatwasser het bevestigt.'}</p></div>;
  }
  if (asked) return (
    <div className="start" role="group" aria-label={washing ? 'Bevestig het stoppen' : 'Bevestig het afzeggen'}>
      <strong>{washing ? `${program ?? 'Programma'} stoppen?` : 'Start afzeggen?'}</strong>
      <p>{washing ? `De vaat is dan nog niet schoon.${minutesLeft ? ` Het programma duurt nog ${left(minutesLeft)}.` : ''}` : `${program ?? 'Het programma'} start dan niet${startsAt ? ` ${at(startsAt, now)}` : ''}.`}</p>
      <button type="button" onClick={() => void go()}>{washing ? 'Ja, stop' : 'Ja, zeg af'}</button>
      <button type="button" className="second" onClick={() => setAsked(false)}>Toch niet</button>
    </div>
  );
  const trouble = wrong ?? (last?.action === 'stop' && last.status === 'failed' && now - last.at < 10 * MINUTE ? `Niet gelukt. ${last.reason}` : null);
  return (
    <div className="start">
      {!washing && startsAt && <p>{program ?? 'Het programma'} start {at(startsAt, now)}{minutesLeft ? ` en is klaar rond ${clock(startsAt + minutesLeft * MINUTE)}` : ''}.</p>}
      {trouble && <p role="alert">{trouble}</p>}
      <button type="button" className="second" onClick={() => setAsked(true)}>{washing ? 'Stop programma' : 'Zeg start af'}</button>
    </div>
  );
}
