import { Fragment, useState, useSyncExternalStore } from 'react';
import { watts } from '../../shared/format.ts';
import type { Device, Settings, State } from '../../shared/types.ts';
import { details, power, status } from './deviceText.ts';

const upright = matchMedia('(max-aspect-ratio: 1/1)');
const onTurn = (changed: () => void) => { upright.addEventListener('change', changed); return () => upright.removeEventListener('change', changed); };

/** On the wall the details stand beside the list. On a phone they open below the device itself. */
export function Devices({ state, change }: { state: State; change: (patch: Partial<Settings>) => void }) {
  const [id, setId] = useState<string | null>(null);
  const phone = useSyncExternalStore(onTurn, () => upright.matches);
  const selected = state.devices.find((d) => d.id === id) ?? (phone ? undefined : state.devices[0]);
  const rename = (roomNames: Record<string, string>) => change({ roomNames: { ...state.settings.roomNames, ...roomNames } });
  return (
    <div className="devices">
      <div className="list">
        {state.devices.map((d) => (
          <Fragment key={d.id}>
            <button type="button" aria-pressed={phone ? undefined : d === selected} aria-expanded={phone ? d === selected : undefined} onClick={() => setId(phone && d === selected ? null : d.id)}>
              <strong>{d.name}</strong><span>{status(d)}</span><span className="power">{power(d)}</span>
            </button>
            {phone && d === selected && <section className="detail" aria-label={d.name}><Details device={d} state={state} rename={rename} /></section>}
          </Fragment>
        ))}
        <p className="rest"><strong>Overig</strong><span>Niet herkend</span><span className="power">{state.rest == null ? 'onbekend' : `± ${watts(state.rest)}`}</span></p>
      </div>
      {selected && !phone && (
        <section className="detail" key={selected.id}>
          <h1>{selected.name}</h1>
          <Details device={selected} state={state} rename={rename} />
        </section>
      )}
    </div>
  );
}

function Details({ device, state, rename }: { device: Device; state: State; rename: (names: Record<string, string>) => void }) {
  return (
    <>
      <dl>{details(device, state).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {device.report.rooms?.map((r) => <RoomName key={r.id} room={r.name} value={state.settings.roomNames[r.id] ?? ''} save={(name) => rename({ [r.id]: name })} />)}
    </>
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
