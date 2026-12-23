import { useEffect, useState } from 'react';
import { DOWNSTAIRS } from '../../shared/lights.ts';
import { aircoMode, chosen, spot, type Shortcut } from '../../shared/shortcuts.ts';
import { clock } from '../../shared/format.ts';
import type { Command, Report, State } from '../../shared/types.ts';
import type { Wish } from './api.ts';
import { asks } from './Climate.tsx';
import { look } from './Downstairs.tsx';
import { confirmStart, look as lookAt } from './source.ts';
import { stops } from './Stop.tsx';
import { going, waits } from './Toggle.tsx';
import { useUpright } from './upright.ts';

const ICONS: Record<Shortcut['kind'], string> = {
  lamps: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.7 10.7c.7.6 1.1 1.4 1.1 2.3h5.2c0-.9.4-1.7 1.1-2.3A6 6 0 0 0 12 3z',
  dishwasher: 'M5 3h14v18H5zM5 8h14M8 5.5h.01M11 5.5h.01M12 11c1.6 1.8 2.4 2.9 2.4 4a2.4 2.4 0 0 1-4.8 0c0-1.1.8-2.2 2.4-4z',
  airco: 'M3 5h18v7H3zM7 9h10M7 15c0 1.8-1.5 1.8-1.5 4M12 15v4M17 15c0 1.8 1.5 1.8 1.5 4'
};
/** Short enough to stand inside the circle. */
const MODES: Record<NonNullable<Report['mode']>, string> = { heating: 'warm', cooling: 'koel', auto: 'auto', dry: 'droog', fanOnly: 'lucht' };

/** How long the question of the dishwasher stands. After that the first tap counts as a first tap again. */
const ARMED = 10_000;
/** A nervous double tap is not a confirmation. */
const DOUBLE = 500;
/** How long it stays visible that something did not work. */
const FAILED = 3 * 60_000;
const START_WAITS = 2 * 60_000;

/** Not with a colon, that would look like a time of day. */
const left = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}u${String(minutes % 60).padStart(2, '0')}`);

const wrong = (c: Command | null | undefined, now: number) => (c && (c.status === 'failed' || c.status === 'expired') && now - c.at < FAILED ? c : null);

interface Tell { say: (text: string | null) => void; open: (device: string) => void }

function Circle({ kind, label, on, busy = false, able = true, word, tap, state }: { kind: Shortcut['kind']; label: string; /** null when it is no switch. */ on: boolean | null; busy?: boolean; able?: boolean; word?: string; tap: () => void; /** For the colour of the circle. */ state?: string }) {
  return (
    <button type="button" {...(on != null && { role: 'switch', 'aria-checked': on })} aria-label={label} aria-busy={busy} aria-disabled={busy || undefined} disabled={!able && !busy} data-state={state ?? (on ? 'on' : undefined)} onClick={() => { if (!busy) tap(); }}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d={ICONS[kind]} /></svg>{word && <small aria-hidden="true">{word}</small>}
    </button>
  );
}

function LampsCircle({ of: { device, kind, name }, state, set, open }: { of: Shortcut; state: State; set: (device: string, lamp: string, on: boolean) => Promise<void> } & Tell) {
  const [tapped, setTapped] = useState<boolean | null>(null), { rooms, able, lit } = look(device, state.settings.downstairs), last = device.control!.last;
  if (!rooms) return <Circle kind={kind} label={`${name}, kies eerst de kamers`} on={null} tap={() => open(device.id)} />;
  const wish = tapped ?? (last?.part === DOWNSTAIRS && waits(last, state.now) ? last.action === 'on' : null);
  const tap = async () => { const to = !lit; setTapped(to); await set(device.id, DOWNSTAIRS, to); setTapped(null); };
  return <Circle kind={kind} label={name} on={wish ?? lit > 0} busy={wish != null} able={able && device.availability === 'live'} tap={() => void tap()} />;
}

function AircoCircle({ of: { device, kind, name }, state, several, set }: { of: Shortcut; /** With more than one, the circle says which it is. The colour tells the rest. */ several: boolean; state: State; set: (device: string, wish: Wish) => Promise<void> } & Tell) {
  const [tapped, setTapped] = useState<boolean | null>(null), { report: { activity, mode }, control } = device;
  const pending = asks(control!.last, state.now), wish = tapped ?? (pending && pending.action !== 'set' ? pending.action === 'on' : null), on = wish ?? activity === 'on', turns = aircoMode(state.settings, state.now), does = mode ?? (on ? turns : undefined);
  const tap = async () => { const to = !on; setTapped(to); await set(device.id, to ? { on: true, mode: turns } : { on: false }); setTapped(null); };
  const word = on && does ? MODES[does] : undefined;
  return <Circle kind={kind} label={wish != null ? `${name}, ${going(wish).toLowerCase()}` : word ? `${name}, ${word}` : name} on={on} busy={wish != null || !!pending} able={device.availability === 'live' && (activity === 'on' || activity === 'off')} word={several ? spot(name) : word} state={on ? (does === 'heating' ? 'warm' : does === 'cooling' ? 'cool' : 'on') : undefined} tap={() => void tap()} />;
}

/** Two taps start Auto with extra dry. The first one asks the machine whether that is possible, and starts nothing. */
function DishwasherCircle({ of: { device, kind, name }, state, say, open, refresh }: { of: Shortcut; state: State; refresh: () => void } & Tell) {
  const [ready, setReady] = useState<{ program: string; at: number } | null>(null), [busy, setBusy] = useState(false), { report: { activity, startsAt, minutesLeft }, control } = device, last = control!.last;
  useEffect(() => {
    if (!ready) return;
    const forget = setTimeout(() => { setReady(null); say(null); }, ARMED);
    return () => clearTimeout(forget);
  }, [ready, say]);
  const runs = activity === 'running', later = activity === 'ready';
  if (runs || later) return <Circle kind={kind} label={`${name} ${runs ? 'loopt' : 'start later'}, open`} on={null} state="on" word={runs ? (minutesLeft ? left(minutesLeft) : 'loopt') : startsAt ? clock(startsAt) : 'later'} tap={() => open(device.id)} />;
  const sent = (last?.action === 'start' && (last.status === 'requested' || last.status === 'sent') && state.now - last.at < START_WAITS) || stops(last, state.now);
  const see = async () => {
    setBusy(true); say(null);
    const found = await lookAt(device.id);
    setBusy(false);
    if (typeof found === 'string') return say(found);
    if (found.obstacle != null) return say(found.obstacle);
    if (!found.quick) return say('Auto met Extra droog kan nu niet. Kies een programma bij Apparaten.');
    setReady({ program: found.quick, at: Date.now() });
    say(`${state.finish ? 'Er zit nog schone vaat in. ' : ''}Tik nog eens voor Auto met Extra droog.`);
  };
  const start = async ({ program, at }: { program: string; at: number }) => {
    if (Date.now() - at < DOUBLE) return;
    setReady(null); setBusy(true); say(null);
    say(await confirmStart(device.id, program, null));
    setBusy(false);
    refresh();
  };
  return <Circle kind={kind} label={ready ? `Start ${name.toLowerCase()} op Auto met Extra droog` : name} on={null} busy={busy || sent} able={device.availability === 'live'} state={ready ? 'asks' : undefined} word={ready ? 'start?' : undefined} tap={() => void (ready ? start(ready) : see())} />;
}

/** The round buttons on the first screen, for what someone does every day. On a narrow screen they wait behind three dots, so that the drawing stays free. */
export function Shortcuts({ state, lamp, climate, open, refresh }: { state: State; lamp: (device: string, lamp: string, on: boolean) => Promise<void>; climate: (device: string, wish: Wish) => Promise<void>; open: (device: string) => void; refresh: () => void }) {
  const [said, say] = useState<string | null>(null), [closed, close] = useState<string | null>(null), [unfolded, unfold] = useState(false), narrow = useUpright(), shown = chosen(state.devices, state.settings, state.now);
  useEffect(() => {
    if (!said) return;
    const forget = setTimeout(() => say(null), ARMED);
    return () => clearTimeout(forget);
  }, [said]);
  if (!shown.length) return null;
  const failed = shown.map(({ kind, device }) => wrong(kind === 'lamps' ? device.control!.failed?.find((c) => c.part === DOWNSTAIRS) : device.control!.last, state.now)).find((c) => c && c.id !== closed);
  const text = said ?? (failed ? `Niet gelukt. ${failed.reason}.` : null);
  return (
    <div className="shortcuts">
      {narrow && <button type="button" className="dots" aria-label="Snel bedienen" aria-expanded={unfolded} onClick={() => { unfold(!unfolded); say(null); }}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg></button>}
      {(!narrow || unfolded) && <div className="circles" role="group" aria-label="Snel bedienen">{shown.map((s) => {
        const tell = { of: s, state, say, open };
        return s.kind === 'lamps' ? <LampsCircle key={s.id} {...tell} set={lamp} /> : s.kind === 'airco' ? <AircoCircle key={s.id} {...tell} several={shown.filter((x) => x.kind === 'airco').length > 1} set={climate} /> : <DishwasherCircle key={s.id} {...tell} refresh={refresh} />;
      })}</div>}
      <div role="status">{text && <p onClick={() => { if (said) say(null); else if (failed) close(failed.id); }}>{text}</p>}</div>
    </div>
  );
}
