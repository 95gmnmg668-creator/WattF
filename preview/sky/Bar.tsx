import { useState } from 'react';
import type { State } from '../../shared/types.ts';
import { Choice } from '../../web/src/Choice.tsx';
import { NIGHTS, chosen } from './source.ts';

/** Chooses one of the nights of the concept. */
export function DemoBar({ example }: { state: State; example: (day: string | null, hour: number | null) => void }) {
  const [index, set] = useState(chosen.index);
  const pick = (i: number) => { chosen.index = i; set(i); example(NIGHTS[i]!.day, NIGHTS[i]!.hour); };
  return <div className="demobar"><Choice name="Avond" options={NIGHTS.map((n, i) => ({ value: i, label: n.label }))} value={index} pick={pick} /></div>;
}
