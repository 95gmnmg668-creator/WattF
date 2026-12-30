import { useState } from 'react';
import { BINS, dayStart } from '../../shared/bins.ts';
import { dayOf, list } from '../../shared/format.ts';
import type { Bins } from '../../shared/types.ts';
import { Row } from './Settings.tsx';
import { saveBins } from './source.ts';

/** Takes the days on which the bins are emptied, as a pasted list. */
export function BinRow({ bins: { count, next, until }, refresh }: { bins: Bins; refresh: () => void }) {
  const [text, setText] = useState<string | null>(null), [sure, setSure] = useState(false), [wrong, setWrong] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const save = async (what: string | null) => {
    setBusy(true);
    const problem = await saveBins(what);
    setBusy(false); setWrong(problem); setSure(false);
    if (!problem) { setText(null); refresh(); }
  };
  const note = wrong ?? (text != null ? 'Plak een regel per keer, zoals: 2030-01-31 restafval. Dit vervangt de vorige lijst.'
    : next ? `Volgende: ${dayOf(dayStart(next.date))}, ${list(next.kinds.map((k) => BINS[k]))}. Nog ${count} ${count === 1 ? 'dag' : 'dagen'}, tot en met ${dayOf(dayStart(until!))}.`
    : until ? `De lijst liep tot en met ${dayOf(dayStart(until))}. Plak een nieuwe.`
    : 'WattF zegt de avond ervoor welke kliko buiten moet, en na het legen dat hij weer naar binnen mag. De dagen blijven op je eigen computer.');
  return (
    <Row name="Kliko-dagen" also="afval vuilnis container" note={note}>
      <div className="link bins">
        {text != null && <textarea className="name" rows={5} aria-label="Lijst met kliko-dagen" autoComplete="off" spellCheck={false} value={text} onChange={(e) => { setText(e.target.value); setWrong(null); }} />}
        {text != null && <button type="button" disabled={busy || !text.trim()} onClick={() => void save(text)}>Bewaar</button>}
        <button type="button" onClick={() => { setWrong(null); setSure(false); setText(text == null ? '' : null); }}>{text != null ? 'Annuleer' : until ? 'Nieuwe lijst' : 'Plak lijst'}</button>
        {text == null && until && <button type="button" disabled={busy} onClick={() => (sure ? void save(null) : setSure(true))}>{sure ? 'Zeker weten?' : 'Wis'}</button>}
      </div>
    </Row>
  );
}
