import { useEffect, useRef, useState } from 'react';
import { clock } from '../../shared/format.ts';
import { localHour, startOfDay, HOUR } from '../../shared/time.ts';
import type { State } from '../../shared/types.ts';
import { Choice } from './Choice.tsx';
import { places } from './source.ts';

const DAYS: { value: string | null; label: string }[] = [{ value: 'gewoon', label: 'Gewone dag' }, { value: 'mist', label: 'Koud en mistig' }, { value: 'regen', label: 'Regen' }, { value: 'zon', label: 'Veel zon' }, { value: 'nacht', label: 'Nacht' }];

/** Only for the imitated home: look at another kind of day. */
export function DemoBar({ state, example }: { state: State; example: (day: string | null, hour: number | null) => void }) {
  // the preview only has a today as long as its recorded weather is recent
  const today = import.meta.env.MODE !== 'preview' || places.names().length > 0;
  const day = state.demo!.day, actual = Math.round(localHour(state.now) * 4) / 4;
  const [drag, setDrag] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const hour = drag ?? actual;

  const slide = (value: number) => {
    setDrag(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { example(day, value); setDrag(null); }, 120);
  };

  return (
    <div className="demobar">
      <Choice name="Voorbeelddag" options={today ? [{ value: null, label: 'Vandaag' }, ...DAYS] : DAYS} value={day} pick={(d) => { setDrag(null); example(d, null); }} />
      {day && (
        <label>
          <input type="range" min={0} max={23.75} step={0.25} value={hour} aria-label="Tijdstip van de dag" aria-valuetext={clock(startOfDay(state.now) + hour * HOUR)} onChange={(e) => slide(Number(e.target.value))} />
          <span>{clock(startOfDay(state.now) + hour * HOUR)}</span>
        </label>
      )}
    </div>
  );
}
