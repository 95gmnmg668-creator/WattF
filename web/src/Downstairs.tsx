import { useState } from 'react';
import { DOWNSTAIRS, downstairs, indoors, lampsOf } from '../../shared/lights.ts';
import type { Device, LampGroup, State } from '../../shared/types.ts';
import { going, waits } from './Toggle.tsx';

const powerSign = <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v9M6.5 6.5a8 8 0 1 0 11 0" /></svg>;

/** The rooms downstairs and how many of their lamps burn. `rooms` is null as long as nobody knows which rooms those are. */
function look({ report: { lamps = [], groups = [] } }: Device, picked: string[] | null) {
  const rooms = downstairs(groups, picked), ids = rooms?.length ? lampsOf(groups, rooms) : [], able = lamps.filter((l) => ids.includes(l.id) && l.reachable);
  return { rooms: ids.length ? rooms : null, able: able.length > 0, lit: able.filter((l) => l.on).length };
}

/** On the first screen: all lamps downstairs on or off, and nothing else. */
export function DownstairsWidget({ state, set, choose }: { state: State; set: (device: string, lamp: string, on: boolean) => Promise<void>; /** Opens the place where someone picks the rooms. */ choose: (device: string) => void }) {
  const [tapped, setTapped] = useState<boolean | null>(null), device = state.devices.find((d) => d.control && d.report.lamps);
  if (!device || indoors(device.report.groups ?? []).length < 2) return null;
  const { rooms, able, lit } = look(device, state.settings.downstairs), last = device.control!.last;
  if (!rooms) return <button type="button" className="widget" onClick={() => choose(device.id)}>{powerSign}<span>Beneden<small>Kies de kamers</small></span></button>;
  const wish = tapped ?? (last?.part === DOWNSTAIRS && waits(last, state.now) ? last.action === 'on' : null), on = wish ?? lit > 0, live = device.availability === 'live' && able;
  const wrong = wish == null && device.control!.failed?.some((c) => c.part === DOWNSTAIRS);
  const tap = async () => { if (wish != null) return; setTapped(!on); await set(device.id, DOWNSTAIRS, !on); setTapped(null); };
  return (
    <button type="button" className="widget" role="switch" aria-label="Lampen beneden" aria-checked={on} aria-busy={wish != null} aria-disabled={wish != null || undefined} disabled={wish == null && !live} onClick={() => void tap()}>
      {powerSign}
      <span>Beneden<small>{wish != null ? going(wish) : !live ? 'Niet bereikbaar' : wrong ? 'Niet gelukt' : lit ? `${lit} ${lit > 1 ? 'lampen' : 'lamp'} aan` : 'Uit'}</small></span>
    </button>
  );
}

/** The same button between the lamps. Which rooms are downstairs someone picks once, unless a zone in the Hue app tells. */
export function Downstairs({ device, picked, wish, pick, set }: { device: Device; picked: string[] | null; wish: boolean | null; pick: (rooms: string[]) => Promise<void>; set: (on: boolean, rooms: string[]) => void }) {
  const [draft, setDraft] = useState<string[] | null>(null), groups: LampGroup[] = device.report.groups ?? [], choice = indoors(groups), { rooms, able, lit } = look(device, picked);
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
  return (
    <div className="downstairs">
      <button type="button" className="main" aria-busy={wish != null} aria-disabled={wish != null || undefined} disabled={wish == null && (!able || device.availability !== 'live')} onClick={() => { if (wish == null) set(!lit, rooms); }}>
        {powerSign}{wish != null ? `Beneden ${going(wish).toLowerCase()}` : lit ? 'Zet beneden uit' : 'Zet beneden aan'}
      </button>
      <button type="button" aria-label="Wijzig welke kamers beneden zijn" onClick={() => setDraft(rooms)}>Wijzig</button>
    </div>
  );
}
