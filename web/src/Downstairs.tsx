import { useState } from 'react';
import { DOWNSTAIRS, floor, indoors, lampsOf, UPSTAIRS, type Floor } from '../../shared/lights.ts';
import type { Device, LampGroup } from '../../shared/types.ts';
import { going } from './Toggle.tsx';

const powerSign = <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v9M6.5 6.5a8 8 0 1 0 11 0" /></svg>;

/** The rooms on a floor and how many of their lamps burn. `rooms` is null as long as nobody knows which rooms those are. */
export function look({ report: { lamps = [], groups = [] } }: Device, picked: string[] | null, which: Floor = DOWNSTAIRS) {
  const rooms = floor(groups, picked, which), ids = rooms?.length ? lampsOf(groups, rooms) : [], able = lamps.filter((l) => ids.includes(l.id) && l.reachable);
  return { rooms: ids.length ? rooms : null, able: able.length > 0, count: able.length, lit: able.filter((l) => l.on).length };
}

/** All lamps of a floor on or off, between the lamps. Which rooms are downstairs someone picks once, unless a zone in the Hue app tells. */
export function Downstairs({ device, picked, wish, pick, set }: { device: Device; picked: string[] | null; wish: (floor: Floor) => boolean | null; pick: (rooms: string[]) => Promise<void>; set: (floor: Floor, on: boolean, rooms: string[]) => void }) {
  const [draft, setDraft] = useState<string[] | null>(null), groups: LampGroup[] = device.report.groups ?? [], choice = indoors(groups), { rooms } = look(device, picked);
  if (choice.length < 2) return null;
  if (draft) return (
    <form className="downstairs" onSubmit={(e) => { e.preventDefault(); void pick(draft).then(() => setDraft(null)); }}>
      <fieldset>
        <legend>Welke kamers zijn beneden?</legend>
        {choice.map((g) => <label key={g.id}><input type="checkbox" checked={draft.includes(g.id)} onChange={(e) => setDraft(e.target.checked ? [...draft, g.id] : draft.filter((x) => x !== g.id))} />{g.name}</label>)}
      </fieldset>
      {groups.some((g) => g.outside) && <p>De lampen buiten doen nooit mee.</p>}
      <div><button type="submit" className="main" disabled={!draft.length}>Bewaar</button><button type="button" onClick={() => setDraft(null)}>Annuleer</button></div>
    </form>
  );
  if (!rooms) return <div className="downstairs"><button type="button" className="main" onClick={() => setDraft([])}>Kies wat beneden is</button></div>;
  const button = (which: Floor, name: string) => {
    const { rooms: own, able, lit } = look(device, picked, which), wants = wish(which);
    if (!own) return null;
    return (
      <button type="button" className="main" aria-busy={wants != null} aria-disabled={wants != null || undefined} disabled={wants == null && (!able || device.availability !== 'live')} onClick={() => { if (wants == null) set(which, !lit, own); }}>
        {powerSign}{wants != null ? `${name} ${going(wants).toLowerCase()}` : `Zet ${name.toLowerCase()} ${lit ? 'uit' : 'aan'}`}
      </button>
    );
  };
  return (
    <div className="downstairs">
      {button(DOWNSTAIRS, 'Beneden')}{button(UPSTAIRS, 'Boven')}
      <button type="button" aria-label="Wijzig welke kamers beneden zijn" onClick={() => setDraft(rooms)}>Wijzig</button>
    </div>
  );
}
