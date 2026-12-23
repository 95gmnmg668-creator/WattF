import { Fragment, useState, useSyncExternalStore } from 'react';
import { clock, watts } from '../../shared/format.ts';
import type { Device, Recognition, Settings, State } from '../../shared/types.ts';
import type { Learn } from './api.ts';
import { details, power, status } from './deviceText.ts';

const upright = matchMedia('(max-aspect-ratio: 1/1)');
const onTurn = (changed: () => void) => { upright.addEventListener('change', changed); return () => upright.removeEventListener('change', changed); };

/** On the wall the details stand beside the list. On a phone they open below the device itself. */
export function Devices({ state, change, learn }: { state: State; change: (patch: Partial<Settings>) => void; learn: (device: string, action: Learn) => void }) {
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
            {phone && d === selected && <section className="detail" aria-label={d.name}><Details device={d} state={state} rename={rename} learn={learn} /></section>}
          </Fragment>
        ))}
        <p className="rest"><strong>Overig</strong><span>Niet herkend</span><span className="power">{state.rest == null ? 'onbekend' : `± ${watts(state.rest)}`}</span></p>
      </div>
      {selected && !phone && (
        <section className="detail" key={selected.id}>
          <h1>{selected.name}</h1>
          <Details device={selected} state={state} rename={rename} learn={learn} />
        </section>
      )}
    </div>
  );
}

function Details({ device, state, rename, learn }: { device: Device; state: State; rename: (names: Record<string, string>) => void; learn: (device: string, action: Learn) => void }) {
  const busy = state.devices.some((d) => d.recognise?.recording && d.id !== device.id);
  const learning = device.recognise && !busy && <Learning name={device.name.toLowerCase()} known={device.recognise} act={(action) => learn(device.id, action)} />, now = !!device.recognise?.recording;
  return (
    <>
      {now && learning}
      <dl>{details(device, state).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {device.report.rooms?.map((r) => <RoomName key={r.id} room={r.name} value={state.settings.roomNames[r.id] ?? ''} save={(name) => rename({ [r.id]: name })} />)}
      {!now && learning}
    </>
  );
}

const RESULT = {
  learned: 'Opgenomen. Vanaf nu probeert WattF hem te herkennen.',
  mixed: 'Opgenomen, maar er ging tegelijk nog iets groots aan. Nog een keer opnemen maakt het zekerder.',
  nothing: 'Er was te weinig te zien op de meter. Er is niets bewaard.'
};

/** WattF sees by itself when the appliance goes on, so starting the recording is all someone has to do. */
function Learning({ name, known, act }: { name: string; known: Recognition; act: (action: Learn) => void }) {
  const { recording, recordings, result } = known;
  if (recording) return (
    <div className="learning" role="status">
      <p>{recording.begun == null ? `Zet de ${name} aan zoals je altijd doet. WattF ziet zelf wanneer hij begint.` : `WattF kijkt mee sinds ${clock(recording.begun)}. Tik als hij klaar is, of laat het zo. Dan stopt het vanzelf.`}</p>
      {recording.begun != null && <button type="button" onClick={() => act('finish')}>Hij is klaar</button>}
      <button type="button" className="second" onClick={() => act('cancel')}>Stop zonder bewaren</button>
    </div>
  );
  return (
    <div className="learning">
      <p role="status">{result ? RESULT[result] : recordings ? `WattF herkent de ${name} aan ${recordings === 1 ? 'één opname' : `${recordings} opnames`}. Het blijft een schatting.` : `WattF kan de ${name} leren herkennen aan het verbruik op de meter.`}</p>
      <button type="button" onClick={() => act('start')}>{recordings ? 'Neem nog een beurt op' : 'Neem een beurt op'}</button>
      {recordings > 0 && <button type="button" className="second" onClick={() => act('forget')}>Vergeet de opnames</button>}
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
