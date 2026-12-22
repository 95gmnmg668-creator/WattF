import { useState } from 'react';
import { watts } from '../../shared/format.ts';
import type { Settings, State } from '../../shared/types.ts';
import { details, power, status } from './deviceText.ts';

export function Devices({ state, change }: { state: State; change: (patch: Partial<Settings>) => void }) {
  const [id, setId] = useState<string | null>(null);
  const selected = state.devices.find((d) => d.id === id) ?? state.devices[0];
  return (
    <div className="devices">
      <div className="list">
        {state.devices.map((d) => (
          <button key={d.id} type="button" aria-pressed={d === selected} onClick={() => setId(d.id)}>
            <strong>{d.name}</strong><span>{status(d)}</span><span className="power">{power(d)}</span>
          </button>
        ))}
        <p className="rest"><strong>Overig</strong><span>Niet herkend</span><span className="power">{state.rest == null ? 'onbekend' : `± ${watts(state.rest)}`}</span></p>
      </div>
      {selected && (
        <section className="detail" key={selected.id}>
          <h1>{selected.name}</h1>
          <dl>{details(selected, state).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {selected.report.rooms?.map((r) => <RoomName key={r.id} room={r.name} value={state.settings.roomNames[r.id] ?? ''} save={(name) => change({ roomNames: { ...state.settings.roomNames, [r.id]: name } })} />)}
        </section>
      )}
    </div>
  );
}

function RoomName({ room, value, save }: { room: string; value: string; save: (name: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <label className="field">{room} is van
      <input type="text" maxLength={14} autoComplete="off" placeholder="Naam" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && save(text)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    </label>
  );
}
