import { useEffect, useState, type ReactNode } from 'react';
import { at as when, capital, clock, list } from '../../shared/format.ts';
import type { Device, StartLook, StartProgram, State } from '../../shared/types.ts';
import { stops } from './Stop.tsx';
import { confirmStart, confirmStop, look } from './source.ts';

const MINUTE = 60_000;
/** After this long someone has to look again before confirming. */
const FORGET = 3 * MINUTE;
/** WattF asks the machine for about a minute whether it worked. */
const UNDER_WAY = 2 * MINUTE;
/** How long a start that failed stays on the screen. */
const RECENT = 10 * MINUTE;

const withExtras = ({ name, extras }: StartProgram) => name + (extras.length ? ` met ${list(extras)}` : '');

/** The dishwasher that has a start button, when it is on and waits for someone. */
export const startable = ({ devices }: State) => devices.find((d) => d.kind === 'dishwasher' && d.control?.start && d.availability === 'live' && d.report.activity === 'on' && d.report.door !== 'open') ?? null;

/** What became of a start that someone asked for on the screen. `waits`: it still has to begin and can be taken back. `failed`: nothing came of it, so the advice is still there. */
export function startOf({ devices, now }: State): { device: Device; title: string; text: string; waits: boolean; failed?: true } | null {
  const device = devices.find((d) => d.kind === 'dishwasher' && d.control?.start), last = device?.control?.last;
  if (!device || last?.by !== 'person') return null;
  const { activity, startsAt, program, minutesLeft } = device.report;
  if (stops(last, now)) return last.washing ? null : { device, title: 'De start wordt afgezegd.', text: 'Even wachten tot de vaatwasser het bevestigt.', waits: false };
  if (last.action !== 'start' || activity === 'running') return null;
  if (activity === 'ready') return startsAt == null ? null : { device, title: `De vaatwasser start ${when(startsAt, now)}.`, text: `${program ? `${program}. ` : ''}${minutesLeft ? `Klaar rond ${clock(startsAt + minutesLeft * MINUTE)}. ` : ''}Het is ingepland, je hoeft niets te doen.`, waits: true };
  if ((last.status === 'requested' || last.status === 'sent') && now - last.at < UNDER_WAY) return { device, title: 'De start is onderweg.', text: 'Even wachten tot de vaatwasser het bevestigt.', waits: false };
  if ((last.status === 'failed' || last.status === 'expired') && now - last.at < RECENT) return { device, title: `De vaatwasser is niet ${last.start > last.at + MINUTE ? 'ingepland' : 'gestart'}.`, text: last.reason ?? '', waits: false, failed: true };
  return null;
}

/**
 * One tap starts the dishwasher at the moment of the tip, or now. Only when something would surprise someone, another
 * program than the one on the machine or clean dishes that are still in it, WattF first asks again.
 */
export function StartTip({ device, moment, now, full, started, label, beside }: { device: Device; now: number; /** null: now. */ moment: number | null; full: boolean; started: () => void; label: string; /** Another button next to it. */ beside?: ReactNode }) {
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null), [asked, setAsked] = useState<{ program: StartProgram; machine: string | null; moment: number | null } | null>(null);
  useEffect(() => {
    if (!asked) return;
    const forget = setTimeout(() => setAsked(null), FORGET);
    return () => clearTimeout(forget);
  }, [asked]);

  const go = async (program: StartProgram, at: number | null) => {
    setBusy(true);
    const trouble = await confirmStart(device.id, program.id, at);
    setWrong(trouble); setAsked(null); setBusy(false);
    started();
  };
  const see = async () => {
    setBusy(true); setWrong(null);
    const found: StartLook | string = await look(device.id, moment);
    setBusy(false);
    if (typeof found === 'string') return setWrong(found);
    if (found.obstacle != null) return setWrong(found.obstacle);
    const program = found.programs.find((p) => p.id === found.suggested)!, other = found.machine && found.machine !== program.name ? found.machine : null;
    if (full || other) return setAsked({ program, machine: other, moment });
    await go(program, moment);
  };

  // what was asked about stays what a yes is for, also when the tip moves on
  if (asked) return (
    <>
      {full && <p className="gain" role="alert">Let op: volgens WattF zit er nog schone vaat in.</p>}
      <p className="gain">{asked.machine ? `Op de vaatwasser staat nu ${asked.machine}. WattF maakt er ${withExtras(asked.program)} van` : `${capital(withExtras(asked.program))}`}{asked.moment == null ? '' : `, ${when(asked.moment, now)}`}.</p>
      <div className="answer">
        <button type="button" disabled={busy} onClick={() => void go(asked.program, asked.moment)}>{busy ? 'Even wachten' : 'Ja, dat is goed'}</button>
        <button type="button" disabled={busy} onClick={() => setAsked(null)}>Nee</button>
      </div>
    </>
  );
  return (
    <>
      {wrong && <p className="gain" role="alert">{wrong}</p>}
      <div className="answer">
        <button type="button" className="go" disabled={busy} onClick={() => void see()}>{busy ? 'Even kijken' : label}</button>
        {beside}
      </div>
    </>
  );
}

/** Takes back a start that still waits. */
export function StartBack({ device, refresh }: { device: Device; refresh: () => void }) {
  const [busy, setBusy] = useState(false), [wrong, setWrong] = useState<string | null>(null);
  const back = async () => { setBusy(true); setWrong(await confirmStop(device.id, false)); setBusy(false); refresh(); };
  return (
    <>
      {wrong && <p className="gain" role="alert">{wrong}</p>}
      <div className="answer"><button type="button" disabled={busy} onClick={() => void back()}>{busy ? 'Even wachten' : 'Toch niet'}</button></div>
    </>
  );
}

/** Switches off the rooms where the lamps have been on for hours. */
export function LampsOff({ devices, rooms, lamp, close, now }: { devices: Device[]; rooms: string[]; now: number; lamp: (device: string, lamp: string, on: boolean) => Promise<void>; close: () => void }) {
  const [busy, setBusy] = useState(false), [tried, setTried] = useState(false);
  // a plug in the room can be on as well, and WattF never switches one
  const lit = devices.flatMap(({ id, kind, availability, control, report: { groups = [], lamps = [] } }) => (kind === 'lights' && availability === 'live' && control ? groups.filter((g) => rooms.includes(g.id) && lamps.some((l) => l.on && l.reachable && g.lamps.includes(l.id))).map((g) => ({ device: id, room: g.id })) : []));
  const failed = tried && !busy ? devices.flatMap((d) => d.control?.failed ?? []).find((c) => c.part && rooms.includes(c.part) && now - c.at < MINUTE) : null;
  const off = async () => { setBusy(true); for (const { device, room } of lit) await lamp(device, room, false); setTried(true); setBusy(false); };
  return (
    <>
      {failed && <p role="alert">Niet gelukt. {failed.reason}.</p>}
      {lit.length > 0 && <button type="button" disabled={busy} onClick={() => void off()}>{busy ? 'Gaat uit' : 'Doe uit'}</button>}
      <button type="button" className={lit.length ? 'second' : undefined} onClick={close}>{lit.length ? 'Laat maar aan' : 'Regel ik'}</button>
    </>
  );
}
