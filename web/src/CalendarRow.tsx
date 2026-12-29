import { useRef, useState } from 'react';
import { capital, clock, dayName, dayOf } from '../../shared/format.ts';
import type { Calendar } from '../../shared/types.ts';
import { Row } from './Settings.tsx';
import { linkCalendar } from './source.ts';

const STEPS = 'https://github.com/95gmnmg668-creator/WattF/blob/main/docs/agenda.md';

/** Links the family calendar of an iPhone, and tells when it was last delivered. */
export function CalendarRow({ calendar: { linked, at, count, age, problem }, now, refresh }: { calendar: Calendar; now: number; refresh: () => void }) {
  const [address, setAddress] = useState<string | null>(null), [sure, setSure] = useState(false), [wrong, setWrong] = useState(''), [copied, setCopied] = useState(false);
  const box = useRef<HTMLInputElement>(null), local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const link = async (on: boolean) => {
    setWrong(''); setSure(false); setCopied(false);
    try { setAddress(await linkCalendar(on)); refresh(); } catch { setWrong('Dat lukt nu niet.'); }
  };
  const copy = () => {
    box.current!.focus();
    box.current!.setSelectionRange(0, address!.length);
    // the newer way to copy only exists on https
    setCopied(document.execCommand('copy'));
  };

  const day = at == null ? '' : `${age === 'expired' ? dayOf(at) : dayName(at, now)} om ${clock(at)}`;
  const got = at == null ? 'Nog niets ontvangen.' : `${capital(day)} ontvangen. ${count === 1 ? 'Nog 1 afspraak' : `Nog ${count || 'geen'} afspraken`} in deze lijst.${age === 'fresh' ? '' : ' Daarna kwam er niets meer.'}`;
  const note = wrong || (problem ? `De laatste keer sturen lukte niet. ${problem}` : address && at == null ? 'Plak dit adres in Opdrachten. Je ziet het alleen nu. Deel het met niemand.'
    : linked ? got : local ? 'Open WattF op je iPhone om je agenda te koppelen.' : 'Je iPhone stuurt elke dag de tijd en titel van je afspraken, over je eigen wifi. Ze zijn te zien voor iedereen die dit scherm ziet.');

  return (
    <Row name="Agenda van je iPhone" also="kalender afspraken" note={note}>
      <div className="link">
        {address && at == null && <input ref={box} className="name" readOnly aria-label="Adres voor Opdrachten" value={address} onFocus={(e) => e.target.select()} />}
        {address && at == null && <button type="button" onClick={copy}>{copied ? 'Gekopieerd' : 'Kopieer'}</button>}
        {!linked && !local && <button type="button" onClick={() => void link(true)}>Koppel</button>}
        {linked && <button type="button" onClick={() => (sure ? void link(false) : setSure(true))}>{sure ? 'Zeker weten?' : 'Ontkoppel'}</button>}
        {linked && at == null && <a href={STEPS} target="_blank" rel="noreferrer">Stappen</a>}
      </div>
    </Row>
  );
}
