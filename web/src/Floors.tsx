import { useState } from 'react';
import { FLOORS, lampsOn, type Floor } from '../../shared/lights.ts';
import type { Device } from '../../shared/types.ts';

/** How many lamps of a floor burn. `known` is false as long as nobody placed a room there. */
export function look({ report: { lamps = [], groups = [] } }: Device, floor: Floor) {
  const ids = lampsOn(groups, floor), own = lamps.filter((l) => ids.includes(l.id)), able = own.filter((l) => l.reachable);
  return { known: own.length > 0, all: own.length, count: able.length, lit: able.filter((l) => l.on).length };
}

/** That in words, for on the card. */
export function tell({ all, count, lit }: ReturnType<typeof look>): string {
  const lamps = (n: number) => `${n} ${n === 1 ? 'lamp' : 'lampen'}`, away = all - count;
  if (!count) return `${lamps(all)}, niet bereikbaar`;
  return `${lit ? `${lit} van ${lamps(all)} aan` : `${lamps(all)}, uit`}${away ? `, ${away} niet bereikbaar` : ''}`;
}

export const back = <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>;

/** Which room is on which floor, and whose room it is. Takes the whole screen, and keeps every tap at once. */
export function Arrange({ device, names, save, rename, close }: { device: Device; names: Record<string, string>; save: (floors: Record<string, Floor>) => Promise<void>; rename: (names: Record<string, string>) => void; close: () => void }) {
  const rooms = (device.report.groups ?? []).filter((g) => g.type === 'room');
  const [floors, setFloors] = useState<Record<string, Floor>>(() => Object.fromEntries(rooms.flatMap((r) => (r.floor ? [[r.id, r.floor]] : []))));
  const place = (room: string, floor: Floor) => { const next = { ...floors, [room]: floor }; setFloors(next); void save(next); };
  return (
    <section className="arrange" aria-label="Kamers indelen">
      <h1 className="to-floors"><button type="button" autoFocus aria-label="Terug naar Verlichting" onClick={close}>{back}</button>Welke kamer hoort waar?</h1>
      {rooms.map((r) => (
        <div className="place" key={r.id}>
          <strong>{r.name}</strong>
          <Owner room={r.name} value={names[r.id] ?? ''} save={(name) => rename({ [r.id]: name })} />
          <div className="choice" role="group" aria-label={r.name}>
            {FLOORS.map((f) => <button key={f.id} type="button" aria-pressed={floors[r.id] === f.id} onClick={() => place(r.id, f.id)}>{f.name}</button>)}
          </div>
        </div>
      ))}
    </section>
  );
}

function Owner({ room, value, save }: { room: string; value: string; save: (name: string) => void }) {
  const [text, setText] = useState(value);
  return <input type="text" maxLength={14} autoComplete="off" aria-label={`${room} is van`} placeholder="Van wie?" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && save(text)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />;
}
