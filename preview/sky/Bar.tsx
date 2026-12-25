import { useState } from 'react';
import type { State } from '../../shared/types.ts';
import { NIGHTS, chosen } from './source.ts';

/** Chooses one of the nights of the concept. Folded up, so that the sky stays free. */
export function DemoBar({ example }: { state: State; example: (day: string | null, hour: number | null) => void }) {
  const [index, set] = useState(chosen.index), [open, setOpen] = useState(false);
  const pick = (i: number) => { chosen.index = i; set(i); setOpen(false); example(NIGHTS[i]!.day, NIGHTS[i]!.hour); };
  return (
    <div className="nights" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      {open && <div className="away" onClick={() => setOpen(false)} />}
      <button type="button" aria-expanded={open} aria-label={`Avond: ${NIGHTS[index]!.label}`} onClick={() => setOpen(!open)}><span>{NIGHTS[index]!.label}<svg aria-hidden="true" viewBox="0 0 10 6"><path d="M1 5l4-4 4 4" /></svg></span></button>
      {open && <ul>{NIGHTS.map((n, i) => <li key={n.label}><button type="button" aria-current={i === index ? 'true' : undefined} onClick={() => pick(i)}>{n.label}</button></li>)}</ul>}
    </div>
  );
}
