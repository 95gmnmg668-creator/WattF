import { useEffect, useRef, useState } from 'react';
import { DOWNSTAIRS, FLOORS, isDownstairs, isFloor, isUpstairs, lampsInside, OUTSIDE, UPSTAIRS } from '../../shared/lights.ts';
import { aircoMode, chosen, gone, spot, type Shortcut } from '../../shared/shortcuts.ts';
import { clock, list } from '../../shared/format.ts';
import type { AircoMode, Command, LampGroup, Report, StartProgram, State } from '../../shared/types.ts';
import type { Wish } from './api.ts';
import { asks, fanName, MODES as SWAPS, modesOf, stoppable } from './Climate.tsx';
import { look } from './Floors.tsx';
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
/** From here on a press is a long one. */
const LONG = 450;

/** Not with a colon, that would look like a time of day. */
const left = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}u${String(minutes % 60).padStart(2, '0')}`);

const wrong = (c: Command | null | undefined, now: number) => (c && (c.status === 'failed' || c.status === 'expired') && now - c.at < FAILED ? c : null);

/** What the ring around a circle tells: how much is on, from 0 to 1, and null when WattF cannot see the device. */
interface Status { part: number | null; tone: 'light' | 'warm' | 'cool' | 'plain' | 'calm'; /** What is on fills clockwise. What is left runs out clockwise, like the hand of a clock. */ down?: boolean }

/** Full means everything is on. Dashes mean nobody knows, so that it does not look as if it is off. */
function Ring({ part, tone, down }: Status) {
  return (
    <svg className="ring" aria-hidden="true" viewBox="0 0 100 100" data-tone={tone}>
      <circle cx="50" cy="50" r="46" className={part == null ? 'gone' : 'track'} />
      {part != null && <circle cx="50" cy="50" r="46" pathLength="100" className="part" style={{ strokeDasharray: `${part * 100} 200`, strokeDashoffset: down ? part * 100 - 100 : 0, opacity: part > 0 ? 1 : 0 }} />}
    </svg>
  );
}

const toneOf = (mode?: string): Status['tone'] => (mode === 'heating' ? 'warm' : mode === 'cooling' ? 'cool' : 'plain');

interface Tell { say: (text: string | null) => void; open: (device: string) => void; /** Whether someone pressed this circle for long, to see more. */ more: boolean; show: (more: boolean) => void }

function Circle({ kind, label, on, busy = false, still = busy, able = true, word, tap, hold, state, ring }: { ring?: Status | null; /** A long press, or the menu key. */ hold?: () => void; kind: Shortcut['kind']; label: string; /** null when it is no switch. */ on: boolean | null; busy?: boolean; /** A tap does nothing now. */ still?: boolean; able?: boolean; word?: string; tap: () => void; /** What is on shows in the ring only. The circle itself changes when it asks something, or when nobody can reach the device. */ state?: 'asks' | 'gone' }) {
  const press = useRef<{ timer?: ReturnType<typeof setTimeout>; long: boolean }>({ long: false }), lift = () => clearTimeout(press.current.timer);
  // Android has its own event for a long press, so whichever comes first counts
  const held = () => { lift(); if (press.current.long) return; press.current.long = true; hold?.(); };
  const down = (e: React.PointerEvent) => { lift(); press.current = { long: false, ...(hold && e.button === 0 && { timer: setTimeout(held, LONG) }) }; };
  const menu = (e: React.MouseEvent) => { if (!hold) return; e.preventDefault(); held(); };
  // letting go after a long press is not a tap
  const click = () => { lift(); const { long } = press.current; press.current.long = false; if (!long && !still) tap(); };
  return (
    <button type="button" {...(on != null && { role: 'switch', 'aria-checked': on })} aria-label={label} aria-busy={busy} aria-disabled={still || undefined} disabled={!able && !busy} data-state={state}
      onPointerDown={down} onPointerUp={lift} onPointerLeave={lift} onPointerCancel={lift} onContextMenu={menu} onClick={click}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d={ICONS[kind]} /></svg>{word && <small aria-hidden="true">{word}</small>}{ring && <Ring {...ring} />}
    </button>
  );
}

/** The floors with their rooms next to them, what is outside and the zones, each with one tap on or off. */
function Rooms({ device, state, set }: { device: Shortcut['device']; state: State; set: (device: string, lamp: string, on: boolean) => Promise<void> }) {
  const [tapped, setTapped] = useState<Record<string, boolean>>({}), { report: { lamps = [], groups = [] }, control } = device, last = control!.last, live = device.availability === 'live';
  const button = (id: string, name: string, able: boolean, lit: boolean, lead = false) => {
    const wish = tapped[id] ?? (last?.part === id && waits(last, state.now) ? last.action === 'on' : null);
    const tap = async () => { if (wish != null) return; setTapped((t) => ({ ...t, [id]: !lit })); await set(device.id, id, !lit); setTapped((t) => Object.fromEntries(Object.entries(t).filter(([x]) => x !== id))); };
    return <button key={id} type="button" className={lead ? 'lead' : undefined} role="switch" aria-checked={wish ?? lit} aria-busy={wish != null} aria-disabled={wish != null || undefined} disabled={wish == null && (!able || !live)} data-state={(wish ?? lit) ? 'on' : undefined} onClick={() => void tap()}>{name}</button>;
  };
  const group = (g: LampGroup) => {
    const own = lamps.filter((l) => g.lamps.includes(l.id)), able = own.filter((l) => l.reachable);
    return button(own.length === 1 ? own[0]!.id : g.id, g.name, able.length > 0, able.some((l) => l.on));
  };
  const rooms = groups.filter((g) => g.type === 'room'), floors = FLOORS.map((f) => ({ ...f, ...look(device, f.id) })).filter((f) => f.known);
  // the floors stand there already, also when the Hue app has a zone for them
  const zones = groups.filter((g) => g.type === 'zone' && !floors.some((f) => f.name.toLowerCase() === g.name.trim().toLowerCase() || (f.id === DOWNSTAIRS ? isDownstairs(g.name) || g.downstairs : f.id === UPSTAIRS && isUpstairs(g.name)))), rest = [...rooms.filter((r) => !r.floor), ...zones];
  return (
    <div className="more floors" role="group" aria-label="Lampen per verdieping">
      {floors.map((f) => <div key={f.id}>{button(f.id, f.name, f.count > 0, f.lit > 0, true)}<div>{rooms.filter((r) => r.floor === f.id).map(group)}</div></div>)}
      {rest.length > 0 && <div>{floors.length > 0 && <span className="lead">Overig</span>}<div>{rest.map(group)}</div></div>}
    </div>
  );
}

/** WattF cannot reach it, so it is neither on nor off. */
const Gone = ({ kind, name }: { kind: Shortcut['kind']; name: string }) => <Circle kind={kind} label={`${name}, niet bereikbaar`} on={null} able={false} word="offline" state="gone" ring={{ part: null, tone: 'plain' }} tap={() => {}} />;

function LampsCircle({ of: { device, kind, name }, state, set, open, more, show }: { of: Shortcut; state: State; set: (device: string, lamp: string, on: boolean) => Promise<void> } & Tell) {
  const [tapped, setTapped] = useState<boolean | null>(null), { known, lit, count } = look(device, DOWNSTAIRS), last = device.control!.last;
  // the garden does not count
  const above = FLOORS.filter((f) => f.id !== DOWNSTAIRS && f.id !== OUTSIDE).map((f) => ({ name: f.name.toLowerCase(), ...look(device, f.id) })).filter((f) => f.count), inside = lampsInside(device.report), house = inside.length, burn = inside.filter((l) => l.on).length;
  // `extra` is what a tap is about to change, before the lamps themselves tell
  const ring = (extra: number): Status => ({ part: (burn + extra) / house, tone: 'light' });
  const hold = () => show(!more), others = more && <Rooms device={device} state={state} set={set} />;
  if (gone(device)) return <Gone kind={kind} name={name} />;
  if (!known) return <><Circle kind={kind} label={`${name}, kies eerst de kamers`} on={null} ring={house ? ring(0) : null} tap={() => open(device.id)} hold={hold} />{others}</>;
  if (!house) return <Gone kind={kind} name={name} />;
  const upstairs = above.map((f) => `, ${f.name} ${f.lit} van ${f.count} aan`).join('');
  // no power downstairs, but upstairs can still be reached
  if (!count) return <><Circle kind={kind} label={`${name}, niet bereikbaar${upstairs}`} on={null} ring={ring(0)} tap={hold} hold={hold} />{others}</>;
  const wish = tapped ?? (last?.part === DOWNSTAIRS && waits(last, state.now) ? last.action === 'on' : null);
  const tap = async () => { const to = !lit; setTapped(to); await set(device.id, DOWNSTAIRS, to); setTapped(null); };
  const burns = wish == null ? lit : wish ? Math.max(lit, 1) : 0;
  return <><Circle kind={kind} label={`${name}, ${wish != null ? going(wish).toLowerCase() : lit ? `${lit} van ${count} aan` : 'alles uit'}${upstairs}`} on={wish ?? lit > 0} busy={wish != null} ring={ring(burns - lit)} able={device.availability === 'live'} tap={() => void tap()} hold={hold} />{others}</>;
}

function AircoCircle({ of: { device, kind, name }, state, several, set, more, show }: { of: Shortcut; /** With more than one, the circle says which it is. The colour tells the rest. */ several: boolean; state: State; set: (device: string, wish: Wish) => Promise<void> } & Tell) {
  const [tapped, setTapped] = useState<boolean | null>(null), { report: { activity, mode, fan, purifies }, control } = device, turns = aircoMode(state.settings, state.now), [asked, setAsked] = useState<AircoMode | null>(null);
  const pending = asks(control!.last, state.now), wish = tapped ?? (pending && pending.action !== 'set' ? pending.action === 'on' : null), on = wish ?? activity === 'on', busy = wish != null || !!pending;
  const does = (wish && (asked ?? pending?.mode)) || mode || (on ? turns : undefined), able = device.availability === 'live' && (activity === 'on' || activity === 'off');
  const ask = async (to: AircoMode | null) => { setTapped(to != null); setAsked(to); show(false); await set(device.id, to ? { on: true, mode: to } : { on: false }); setTapped(null); };
  const [detail, setDetail] = useState<Wish | null>(null), blows = detail && 'fan' in detail ? detail.fan : pending?.fan ?? fan?.now, cleans = detail && 'purify' in detail ? detail.purify : pending?.purify ?? purifies, still = busy || !!detail;
  // stays open, so that someone can go on with the next thing
  const adjust = async (to: Wish) => { setDetail(to); await set(device.id, to); setDetail(null); };
  const off = tapped == null && !detail && stoppable(pending, state.now);
  if (gone(device)) return <Gone kind={kind} name={name} />;
  const word = on && does ? MODES[does] : undefined;
  return (
    <>
      <Circle kind={kind} label={wish != null ? `${name}, ${going(wish).toLowerCase()}` : word ? `${name}, ${word}` : name} on={on} busy={still} still={still && !off} able={able} word={several ? spot(name) : word} ring={on ? { part: 1, tone: toneOf(does) } : null} tap={() => void ask(on ? null : turns)} hold={() => show(!more)} />
      {more && (
        <div className="more" role="group" aria-label={`Stand van ${name}`}>
          {modesOf(device).map((to) => { const now = on && does === to; return <button key={to} type="button" aria-pressed={now} disabled={still || !able} data-state={now ? (to === 'heating' ? 'warm' : to === 'cooling' ? 'cool' : 'on') : undefined} onClick={() => { if (now) show(false); else void ask(to); }}>{SWAPS[to]}</button>; })}
          {on && <button type="button" disabled={(still && !off) || !able} onClick={() => void ask(null)}>Uit</button>}
          {on && fan && (
            <div role="group" aria-label="Ventilator">
              <span>Ventilator</span>
              {fan.can.map((f) => <button key={f} type="button" aria-pressed={f === blows} disabled={still || !able} data-state={f === blows ? 'on' : undefined} onClick={() => { if (f !== blows) void adjust({ fan: f }); }}>{fanName(f)}</button>)}
            </div>
          )}
          {purifies != null && (
            <div>
              <button type="button" role="switch" aria-checked={on && !!cleans} aria-busy={cleans !== purifies} disabled={still || !able || !on} data-state={on && cleans ? 'on' : undefined} onClick={() => void adjust({ purify: !purifies })}>Luchtzuivering</button>
              {!on && <span>Alleen als hij aanstaat</span>}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** Two taps start Auto with extra dry. The first one asks the machine whether that is possible, and starts nothing. After a long press the other programs stand there, and those take two taps as well. */
function DishwasherCircle({ of: { device, kind, name }, state, say, open, more, show, refresh }: { of: Shortcut; state: State; refresh: () => void } & Tell) {
  const [ready, setReady] = useState<{ program: string; at: number } | null>(null), [busy, setBusy] = useState(false), [programs, setPrograms] = useState<StartProgram[]>([]), { report: { activity, startsAt, minutesLeft, partLeft }, control } = device, last = control!.last;
  useEffect(() => {
    if (!ready) return;
    const forget = setTimeout(() => { setReady(null); say(null); }, ARMED);
    return () => clearTimeout(forget);
  }, [ready, say]);
  if (gone(device)) return <Gone kind={kind} name={name} />;
  const runs = activity === 'running', later = activity === 'ready';
  if (runs || later) return <Circle kind={kind} label={`${name} ${runs ? 'loopt' : 'start later'}, open`} on={null} ring={runs ? { part: partLeft ?? 0, tone: 'calm', down: true } : null} word={runs ? (minutesLeft ? left(minutesLeft) : 'loopt') : startsAt ? clock(startsAt) : 'later'} tap={() => open(device.id)} />;
  const sent = (last?.action === 'start' && (last.status === 'requested' || last.status === 'sent') && state.now - last.at < START_WAITS) || stops(last, state.now);
  const full = state.finish ? 'Er zit nog schone vaat in. ' : '';
  const ask = async () => {
    setBusy(true); say(null);
    const found = await lookAt(device.id);
    setBusy(false);
    if (typeof found === 'string') say(found);
    else if (found.obstacle != null) say(found.obstacle);
    else return found;
    return null;
  };
  const hold = async () => {
    if (busy || sent) return;
    setReady(null); say(null);
    if (more) return show(false);
    const found = await ask();
    if (!found) return;
    setPrograms(found.programs); show(true);
  };
  const choose = ({ id, name, extras }: StartProgram, at: number) => {
    setReady({ program: id, at });
    say(`${full}Tik nog eens op ${name} om te starten${extras.length ? `, met ${list(extras)}` : ''}.`);
  };
  const see = async () => {
    show(false);
    const found = await ask();
    if (!found) return;
    if (!found.quick) return say('Auto met Extra droog kan nu niet. Kies een programma bij Apparaten.');
    setReady({ program: found.quick, at: Date.now() });
    say(`${full}Tik nog eens voor Auto met Extra droog.`);
  };
  const start = async ({ program, at }: { program: string; at: number }) => {
    if (Date.now() - at < DOUBLE) return;
    setReady(null); setBusy(true); say(null);
    say(await confirmStart(device.id, program, null));
    setBusy(false); show(false);
    refresh();
  };
  const quick = more ? null : ready;
  return (
    <>
      <Circle kind={kind} label={quick ? `Start ${name.toLowerCase()} op Auto met Extra droog` : name} on={null} busy={busy || sent} able={device.availability === 'live'} state={quick ? 'asks' : undefined} word={quick ? 'start?' : undefined} tap={() => void (quick ? start(quick) : see())} hold={() => void hold()} />
      {more && !sent && (
        <div className="more" role="group" aria-label="Programma’s">
          {programs.map((p) => { const asks = ready != null && ready.program === p.id; return <button key={p.id} type="button" disabled={busy} data-state={asks ? 'on' : undefined} onClick={() => { if (asks) void start(ready); else choose(p, Date.now()); }}>{asks ? `Start ${p.name}?` : p.name}</button>; })}
        </div>
      )}
    </>
  );
}

/** The round buttons on the first screen, for what someone does every day. On a narrow screen they wait behind three dots, so that the drawing stays free. */
export function Shortcuts({ state, lamp, climate, open, refresh }: { state: State; lamp: (device: string, lamp: string, on: boolean) => Promise<void>; climate: (device: string, wish: Wish) => Promise<void>; open: (device: string) => void; refresh: () => void }) {
  const [said, say] = useState<string | null>(null), [closed, close] = useState<string | null>(null), [unfolded, unfold] = useState(false), [more, setMore] = useState<string | null>(null), narrow = useUpright(), shown = chosen(state.devices, state.settings, state.now);
  useEffect(() => {
    if (!said) return;
    const forget = setTimeout(() => say(null), ARMED);
    return () => clearTimeout(forget);
  }, [said]);
  const all = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more) return;
    const away = (e: PointerEvent) => { if (!all.current?.contains(e.target as Node)) setMore(null); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMore(null); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [more]);
  if (!shown.length) return null;
  const failed = shown.map(({ kind, device }) => wrong(kind === 'lamps' ? device.control!.failed?.find((c) => isFloor(c.part ?? '') || more === DOWNSTAIRS) : device.control!.last, state.now)).find((c) => c && c.id !== closed);
  const text = said ?? (failed ? `Niet gelukt. ${failed.reason}.` : null);
  return (
    <div className="shortcuts" ref={all}>
      {narrow && <button type="button" className="dots" aria-label="Snel bedienen" aria-expanded={unfolded} onClick={() => { unfold(!unfolded); setMore(null); say(null); }}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg></button>}
      {(!narrow || unfolded) && <div className="circles" role="group" aria-label="Snel bedienen">{shown.map((s) => {
        const tell = { of: s, state, say, open, more: more === s.id, show: (on: boolean) => setMore((m) => (on ? s.id : m === s.id ? null : m)) };
        return s.kind === 'lamps' ? <LampsCircle key={s.id} {...tell} set={lamp} /> : s.kind === 'airco' ? <AircoCircle key={s.id} {...tell} several={shown.filter((x) => x.kind === 'airco').length > 1} set={climate} /> : <DishwasherCircle key={s.id} {...tell} refresh={refresh} />;
      })}</div>}
      <div role="status">{text && <p onClick={() => { if (said) say(null); else if (failed) close(failed.id); }}>{text}</p>}</div>
    </div>
  );
}
