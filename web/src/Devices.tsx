import { useRef, useState } from 'react';
import { capital, monthName, monthOnly, watts } from '../../shared/format.ts';
import { monthAfter } from '../../shared/heatyear.ts';
import { arrange, moved, split } from '../../shared/order.ts';
import { FLOORS, lampsOn, type Floor } from '../../shared/lights.ts';
import { aircoMode } from '../../shared/shortcuts.ts';
import { glow, type Look } from '../../shared/light.ts';
import type { Device, Dishes, HeatYear, Lamp, LampGroup, Settings, State } from '../../shared/types.ts';
import type { BoostTap, Learn, Name, Wish } from './api.ts';
import { BoostPlan } from './Boost.tsx';
import { Climate } from './Climate.tsx';
import { HeatPlan } from './Planned.tsx';
import { Arrange, back, look as lookAt, tell } from './Floors.tsx';
import { Learning } from './Learning.tsx';
import { Dim, Wheel } from './Shine.tsx';
import { NewAppliance, OwnAppliance } from './Own.tsx';
import { Start } from './Start.tsx';
import { usePraise } from './praise.ts';
import { Credits, type PointTap } from './Points.tsx';
import { details, power, status, stopped } from './deviceText.ts';
import { Themes } from './Themes.tsx';
import { going, Toggle, waits } from './Toggle.tsx';
import { useUpright } from './upright.ts';
import { useSort } from './useSort.ts';

/** Open instead of a device, to add one. */
const NEW = '+';

type Switch = (device: string, lamp: string, on: boolean) => Promise<void>;
type Shines = (device: string, lamp: string, look: Look) => Promise<void>;
type ShowTheme = (device: string, scene: string, moving: boolean) => Promise<void>;
type Off = (device: string) => Promise<void>;
type Operate = (device: string, wish: Wish) => Promise<void>;

/** On the wall the details stand beside the list. On a phone they open below the device itself. */
export function Devices({ state, id, open, change, learn, appliance, lamp, shine, theme, climate, boost, answer, tvOff, dishes, point, refresh }: { answer: (id: string, yes: boolean) => void; state: State; /** The device that is open. */ id: string | null; open: (id: string | null) => void; change: (patch: Partial<Settings>) => Promise<void>; learn: (device: string, action: Learn) => void; appliance: (what: Name) => Promise<void>; lamp: Switch; shine: Shines; theme: ShowTheme; climate: Operate; boost: (tap: BoostTap) => Promise<void>; tvOff: Off; dishes: (tap: Dishes) => void; point: (tap: PointTap) => void; refresh: () => void }) {
  const phone = useUpright();
  // the new order shows at once, also while WattF is still saving it
  const [placed, setPlaced] = useState<string[] | null>(null), saving = useRef(0), list = useRef<HTMLDivElement>(null);
  const order = placed ?? state.settings.deviceOrder, { operate, look } = split(arrange(state.devices, order)), devices = [...operate, ...look];
  // WattF makes the id, so what someone just added is known by its name
  const selected = devices.find((d) => d.id === id || (d.own && id === NEW + d.name)) ?? (phone || (id === NEW && state.adds) ? undefined : devices[0]);
  const drop = async (device: string, to: number) => {
    const mine = ++saving.current, group = (operate.some((d) => d.id === device) ? operate : look).map((d) => d.id);
    const all = arrange(state.devices, order).map((d) => d.id), deviceOrder = moved([...order, ...all.filter((x) => !order.includes(x))], group, device, to);
    // what is open on the wall stays open when another device comes first
    if (!phone && selected) open(selected.id);
    setPlaced(deviceOrder);
    await change({ deviceOrder });
    if (mine === saving.current) setPlaced(null);
  };
  const sort = useSort(list, { begin: () => { if (phone) open(null); }, drop: (device, to) => void drop(device, to) });
  const rename = (roomNames: Record<string, string>) => void change({ roomNames: { ...state.settings.roomNames, ...roomNames } });
  // the lamps open with the floors. One floor or the whole arrangement takes their place
  const [part, setPart] = useState<Floor | 'arrange' | null>(null), show = (device: string | null) => { setPart(null); open(device); };
  const floor = selected?.kind === 'lights' && part && part !== 'arrange' ? part : null;
  if (part === 'arrange' && selected?.kind === 'lights' && selected.control && selected.report.groups) return <Arrange device={selected} names={state.settings.roomNames} save={(floors) => change({ floors })} rename={rename} close={() => setPart(null)} />;
  const adding = id === NEW && state.adds, form = <NewAppliance state={state} add={async (name) => { await appliance({ add: name }); open(NEW + name); }} />;
  const row = (d: Device) => (
    <div className="item" key={d.id} data-sort={d.id} data-dragged={d.id === sort.dragging || undefined} style={sort.style(d.id)}>
      <button type="button" aria-pressed={phone ? undefined : d === selected} aria-expanded={phone ? d === selected : undefined} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" {...sort.row(d.id, d.name)} onClick={() => show(phone && d === selected ? null : d.id)}>
        <strong>{d.name}</strong><span>{status(d)}</span><span className="power">{power(d)}</span>
      </button>
      {phone && d === selected && <section className="detail" aria-label={d.name}><Details device={d} state={state} rename={rename} floor={floor} show={setPart} learn={learn} appliance={appliance} reopen={open} lamp={lamp} shine={shine} theme={theme} climate={climate} boost={boost} answer={answer} tvOff={tvOff} dishes={dishes} point={point} refresh={refresh} /></section>}
    </div>
  );
  return (
    <div className="devices">
      <div className="list" ref={list} data-sorting={sort.dragging != null || undefined}>
        <div>{operate.map(row)}</div>
        <div>
          {operate.length > 0 && <h2>Alleen lezen</h2>}
          {look.map(row)}
          <p className="rest"><strong>Overig</strong><span>Niet herkend</span><span className="power">{state.rest == null ? 'onbekend' : `± ${watts(state.rest)}`}</span></p>
          {state.adds && (
            <div className="item">
              <button type="button" className="add" aria-pressed={phone ? undefined : adding} aria-expanded={phone ? adding : undefined} onClick={() => open(phone && adding ? null : NEW)}><strong>+ Voeg een apparaat toe</strong></button>
              {phone && adding && <section className="detail" aria-label="Nieuw apparaat">{form}</section>}
            </div>
          )}
        </div>
        <p className="unseen" role="status">{sort.said}</p>
      </div>
      {adding && !phone && <section className="detail"><h1>Nieuw apparaat</h1>{form}</section>}
      {selected && !phone && (
        <section className="detail" key={selected.id + (floor ?? '')}>
          {!floor && <h1>{selected.name}</h1>}
          <Details device={selected} state={state} rename={rename} floor={floor} show={setPart} learn={learn} appliance={appliance} reopen={open} lamp={lamp} shine={shine} theme={theme} climate={climate} boost={boost} answer={answer} tvOff={tvOff} dishes={dishes} point={point} refresh={refresh} />
        </section>
      )}
    </div>
  );
}

function Details({ device, state, rename, floor, show, learn, appliance, reopen, lamp, shine, theme, climate, boost, answer, tvOff, dishes, point, refresh }: { answer: (id: string, yes: boolean) => void; device: Device; state: State; rename: (names: Record<string, string>) => void; /** The floor whose rooms are open. */ floor: Floor | null; show: (part: Floor | 'arrange' | null) => void; learn: (device: string, action: Learn) => void; appliance: (what: Name) => Promise<void>; /** Opens it by its id, or closes it. */ reopen: (id: string | null) => void; lamp: Switch; shine: Shines; theme: ShowTheme; climate: Operate; boost: (tap: BoostTap) => Promise<void>; tvOff: Off; dishes: (tap: Dishes) => void; point: (tap: PointTap) => void; refresh: () => void }) {
  const busy = state.devices.some((d) => d.recognise?.recording && d.id !== device.id);
  if (device.own && device.recognise) {
    const rows = device.recognise.guess ? details(device, state) : [];
    return (
      <>
        {rows.length > 0 && <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        <OwnAppliance device={device} state={state} busy={busy} act={(action) => learn(device.id, action)} change={(what) => { reopen(device.id); void appliance(what); }} remove={() => { reopen(null); void appliance({ remove: device.id }); }} />
      </>
    );
  }
  const learning = device.recognise && !busy && <Learning name={device.name.toLowerCase()} now={state.now} known={device.recognise} act={(action) => learn(device.id, action)} />, first = !!device.recognise?.result;
  // nothing else matters then
  if (device.recognise?.recording) return learning;
  // while the water heats up the old temperature is only waiting to come back
  const heats = state.boost?.current?.state === 'heating' || state.boost?.current?.state === 'ending';
  return (
    <>
      {first && learning}
      {device.control && device.report.lamps && <Lamps device={device} now={state.now} set={(id, on) => lamp(device.id, id, on)} shine={(id, look) => shine(device.id, id, look)} theme={(id, moving) => theme(device.id, id, moving)} floor={floor} show={show} />}
      {device.kind === 'dishwasher' && !device.simulated && device.availability !== 'unlinked' && <Unload device={device} state={state} tap={dishes} point={point} />}
      {device.control?.start && <Start device={device} now={state.now} full={!!state.finish} refresh={refresh} />}
      {device.control && !(device.kind === 'boiler' && heats) && <Climate key={device.id} mode={aircoMode(state.settings, state.now)} device={device} now={state.now} set={(wish) => climate(device.id, wish)} />}
      {device.kind === 'heatpump' && <HeatPlan state={state} cancel={(id) => answer(id, false)} />}
      {device.kind === 'boiler' && state.boost && <BoostPlan boost={state.boost} allowed={!!device.control} now={state.now} target={device.report.target} act={boost} />}
      {device.control && device.kind === 'tv' && <TvOff device={device} now={state.now} off={() => tvOff(device.id)} />}
      {device.kind === 'heatpump' && state.heatYear && <Year year={state.heatYear} />}
      {!floor && <dl>{details(device, state).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {!(device.control && device.report.groups) && device.report.rooms?.map((r) => <RoomName key={r.id} room={r.name} value={state.settings.roomNames[r.id] ?? ''} save={(name) => rename({ [r.id]: name })} />)}
      {!first && learning}
    </>
  );
}

/** The heating next to its own past. */
function Year({ year: { month, kwh, before, share, verdict } }: { year: HeatYear }) {
  const most = Math.max(kwh, before), percent = Math.round(Math.abs(share) * 100);
  const bar = (label: string, text: string, n: number, color: string) => <div className="versus"><span>{label}</span><strong>{text}</strong><i style={{ width: `${(n / most) * 100}%`, background: color }} /></div>;
  return (
    <section className="year" aria-label="Vergeleken met een jaar eerder">
      <h2>{capital(monthOnly(month))}, {verdict === 'same' ? 'ongeveer evenveel als een jaar eerder' : `${percent}% ${verdict === 'more' ? 'meer' : 'minder'} dan een jaar eerder`}</h2>
      {bar(capital(monthName(month)), `${Math.round(kwh)} kWh`, kwh, 'var(--blue)')}
      {bar(capital(monthName(monthAfter(month, -12))), `± ${Math.round(before)} kWh`, before, 'var(--edge)')}
      <p>± is omgerekend naar hetzelfde weer. Een warmere kamer of meer thuis zijn telt ook mee.</p>
    </section>
  );
}

/** Whether clean dishes are still in it, which only people know. */
function Unload({ device, state: { now, finish, points }, tap, point }: { device: Device; state: State; point: (tap: PointTap) => void; tap: (tap: Dishes) => void }) {
  const { activity } = device.report, { praised, thank, stay, end } = usePraise();
  if (!finish && praised) return <Credits praise={praised} points={points} now={now} tap={point} stay={stay} end={end} />;
  if (finish) return <div className="unload"><p>Er zit nog schone vaat in.</p><button type="button" onClick={() => { thank('dishes'); tap({ at: finish.at, action: 'emptied' }); }}>Uitgeruimd</button></div>;
  if (activity === 'running' || activity === 'ready' || stopped(device)) return null;
  return <div className="unload"><button type="button" onClick={() => tap({ action: 'full' })}>Er zit schone vaat in</button></div>;
}

/** Only a way to switch it off. The button leaves once the television itself is off. */
function TvOff({ device, now, off }: { device: Device; now: number; off: () => Promise<void> }) {
  const [tapped, setTapped] = useState(false), last = device.control?.last, busy = tapped || waits(last, now);
  const wrong = !busy && last && (last.status === 'failed' || last.status === 'expired') && now - last.at < 60_000;
  const tap = async () => { if (busy) return; setTapped(true); await off(); setTapped(false); };
  if (!busy && !wrong && device.report.activity !== 'on') return null;
  return (
    <div className="tv-off">
      {(busy || device.report.activity === 'on') && (
        <button type="button" aria-busy={busy} aria-disabled={busy || undefined} disabled={!busy && device.availability !== 'live'} onClick={() => void tap()}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v9M6.5 6.5a8 8 0 1 0 11 0" /></svg>{busy ? 'Gaat uit' : 'Zet uit'}
        </button>
      )}
      {wrong && <p role="alert">Niet gelukt. {last.reason}.</p>}
    </div>
  );
}

/** The floors of the house with one switch each, and after a tap the rooms of that floor with their lamps. A room that nobody placed stands under the floors. */
function Lamps({ device, now, set, shine, theme, floor, show }: { device: Device; now: number; set: (id: string, on: boolean) => Promise<void>; shine: (id: string, look: Look) => Promise<void>; theme: (id: string, moving: boolean) => Promise<void>; floor: Floor | null; show: (part: Floor | 'arrange' | null) => void }) {
  const { lamps = [], groups = [] } = device.report, [open, setOpen] = useState<string | null>(null), [tapped, setTapped] = useState<Record<string, boolean>>({});
  const last = device.control?.last;
  const wishes = last?.part && last.action !== 'set' && waits(last, now) ? { [last.part]: last.action === 'on', ...tapped } : tapped, wish = (id: string) => wishes[id] ?? null;
  const tap = async (id: string, on: boolean) => {
    if (wish(id) != null) return;
    setTapped((t) => ({ ...t, [id]: on }));
    await set(id, on);
    setTapped((t) => Object.fromEntries(Object.entries(t).filter(([x]) => x !== id)));
  };
  const [lamp, setLamp] = useState<string | null>(null), [asked, setAsked] = useState<Record<string, Look>>({});
  const looks = (id: string) => asked[id] ?? (last?.part === id && last.look && waits(last, now) ? last.look : null);
  const change = async (id: string, look: Look) => {
    setAsked((a) => ({ ...a, [id]: look }));
    await shine(id, look);
    setAsked((a) => Object.fromEntries(Object.entries(a).filter(([x]) => x !== id)));
  };
  const [begun, setGoing] = useState<string | null>(null), busyWith = (id: string) => begun === id || (last?.part === id && last.action === 'set' && waits(last, now));
  const start = async (id: string, moving: boolean) => { setGoing(id); await theme(id, moving); setGoing(null); };
  const live = device.availability === 'live', shineOf = (id: string, name: string, own: Lamp[]) => ({ name, lamps: own, wish: looks(id), able: live && wish(id) == null, set: (look: Look) => void change(id, look) });
  const toggle = (id: string, name: string, on: boolean, able: boolean) => (
    <Toggle name={name} on={on} wish={wish(id)} able={able && device.availability === 'live'} tap={(to) => void tap(id, to)} />
  );
  const trouble = (id: string) => {
    const wrong = wish(id) == null && device.control?.failed?.find((c) => c.part === id && now - c.at < 60_000);
    return wrong && <p role="alert">Niet gelukt. {wrong.reason}</p>;
  };
  /** A lamp of an open room. A tap chooses it, and then the wheel is only about that lamp. */
  const tile = (l: Lamp) => (
    <li key={l.id} style={glow([l]) ?? undefined} data-chosen={lamp === l.id || undefined}>
      <button type="button" className="open" aria-pressed={lamp === l.id} disabled={!l.reachable} onClick={() => setLamp(lamp === l.id ? null : l.id)}>
        <span>{l.name}</span><span className="state">{wish(l.id) != null ? going(wish(l.id)!) : !l.reachable ? 'Niet bereikbaar' : !l.on ? 'Uit' : l.brightness != null ? `${Math.max(1, Math.round(l.brightness))}%` : 'Aan'}</span>
      </button>
      {toggle(l.id, l.name, l.on && l.reachable, l.reachable)}{trouble(l.id)}
    </li>
  );
  const loose = lamps.filter((l) => !groups.some((g) => g.type === 'room' && g.lamps.includes(l.id)));
  const rooms = groups.filter((g) => g.type === 'room'), zones = groups.filter((g) => g.type === 'zone');
  const card = (g: LampGroup) => {
    const own = lamps.filter((l) => g.lamps.includes(l.id)), able = own.filter((l) => l.reachable), lit = able.filter((l) => l.on).length, away = own.length - able.length;
    // in a room with one lamp the switch is that lamp
    const only = own.length === 1 ? own[0]! : null, id = only?.id ?? g.id;
    const state = wish(id) != null ? going(wish(id)!) : [!only ? `${own.length} lampen` : only.name !== g.name && only.name, able.length > 0 && (!lit ? 'uit' : only ? 'aan' : `${lit} aan`), away > 0 && (only || !able.length ? 'niet bereikbaar' : `${away} niet bereikbaar`)].filter(Boolean).join(', ');
    const chosen = own.find((l) => l.id === lamp && l.reachable), about = chosen ? shineOf(chosen.id, chosen.name, [chosen]) : shineOf(id, only?.name ?? g.name, own), light = glow(own);
    return (
      <div className="group" key={g.id}>
        <div className="card" style={light ?? undefined}>
          <button type="button" className="open" aria-expanded={open === g.id} disabled={!able.length} onClick={() => { setOpen(open === g.id ? null : g.id); setLamp(null); }}>
            <span>{g.name}</span><span className="state">{state.charAt(0).toUpperCase() + state.slice(1)}</span>
          </button>
          {toggle(id, only ? (only.name === g.name ? g.name : `${only.name} in ${g.name}`) : `Alles in ${g.name}`, lit > 0, able.length > 0)}
          {able.length > 0 && <Dim {...shineOf(id, only?.name ?? g.name, own)} />}
        </div>
        {trouble(id)}
        {open === g.id && able.length > 0 && (
          <div className="inside">
            <Themes name={g.name} scenes={(device.report.scenes ?? []).filter((s) => s.group === g.id)} busy={busyWith} able={live} start={(to, moving) => void start(to, moving)} trouble={trouble} />
            {!only && <ul>{own.map(tile)}</ul>}
            {!only && about.lamps.some((l) => l.color || l.white || chosen) && <p className="about">{chosen?.name ?? 'Alle lampen'}</p>}
            {chosen && <div className="bare" style={{ '--light': glow([chosen])?.['--light'] } as React.CSSProperties}><Dim {...about} /></div>}
            <Wheel key={chosen?.id ?? id} {...about} />
          </div>
        )}
      </div>
    );
  };
  /** A zone belongs to the floor that has all of its lamps. */
  const within = (g: LampGroup, on: Floor) => { const ids = lampsOn(groups, on); return g.lamps.length > 0 && g.lamps.every((l) => ids.includes(l)); };
  const cards = (list: LampGroup[], title?: string) => list.length > 0 && <section className="cards">{title && <h2>{title}</h2>}{list.map(card)}</section>;
  const switchOf = (on: Floor, name: string) => { const own = lookAt(device, on); return toggle(on, `Alles ${name.toLowerCase()}`, own.lit > 0, own.count > 0); };
  if (floor) {
    const { id, name } = FLOORS.find((f) => f.id === floor)!;
    return (
      <div className="lamps">
        <h1 className="to-floors"><button type="button" autoFocus aria-label="Terug naar de verdiepingen" onClick={() => show(null)}>{back}</button>{name}{switchOf(id, name)}</h1>
        {trouble(id)}
        {cards(rooms.filter((r) => r.floor === id))}
        {cards(zones.filter((z) => within(z, id)), 'Zones')}
      </div>
    );
  }
  const floors = FLOORS.map((f) => ({ ...f, own: lookAt(device, f.id) })).filter((f) => f.own.known), apart = rooms.filter((r) => !r.floor);
  return (
    <div className="lamps">
      {floors.length > 0 && (
        <section className="cards">
          {floors.map(({ id, name, own }) => (
            <div className="group" key={id}>
              <div className="card floor">
                <button type="button" className="open" onClick={() => show(id)}><span>{name}<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></span><span className="state">{wish(id) != null ? going(wish(id)!) : tell(own)}</span></button>
                {switchOf(id, name)}
              </div>
              {trouble(id)}
            </div>
          ))}
        </section>
      )}
      {rooms.length > 1 && <button type="button" className="place-rooms" onClick={() => show('arrange')}>Kamers indelen</button>}
      {cards(apart, floors.length ? 'Nog niet ingedeeld' : undefined)}
      {cards(loose.map((l) => ({ id: l.id, name: l.name, type: 'room', lamps: [l.id] })), groups.length ? 'Zonder kamer' : undefined)}
      {apart.length > 0 && cards(zones.filter((z) => !floors.some((f) => within(z, f.id))), 'Zones')}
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
