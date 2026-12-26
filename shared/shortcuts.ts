import { DOWNSTAIRS, indoors, isDownstairs } from './lights.ts';
import { localDate } from './time.ts';
import type { AircoMode, Device, Settings } from './types.ts';

/** More does not fit calmly on the first screen. */
export const MOST = 4;

/** A round button on the first screen. The id is that of the device, or of the lamps downstairs together. */
export interface Shortcut { id: string; kind: 'lamps' | 'dishwasher' | 'airco'; name: string; device: Device }

/** WattF or its maker cannot reach it, so nobody knows whether it is on. */
export const gone = ({ availability, report }: Device) => availability === 'offline' || availability === 'unlinked' || report.activity === 'offline';

/** Everything that someone may operate with one button, in the order of the screen. */
export function possible(devices: Device[]): Shortcut[] {
  const of = (kind: Shortcut['kind'], found: Device[]) => found.map((device) => ({ id: kind === 'lamps' ? DOWNSTAIRS : device.id, kind, name: kind === 'lamps' ? 'Lampen beneden' : device.name, device }));
  return [
    ...of('lamps', devices.filter((d) => d.control && d.kind === 'lights' && (indoors(d.report.groups ?? []).length > 1 || d.availability === 'offline')).slice(0, 1)),
    ...of('dishwasher', devices.filter((d) => d.control?.start)),
    ...of('airco', devices.filter((d) => d.kind === 'airco' && d.control))
  ];
}

/** Whether an air conditioner cools now, from May to September. */
export const summer = (now: number) => { const month = Number(localDate(now).slice(5, 7)); return month >= 5 && month <= 9; };

type Chosen = Pick<Settings, 'shortcuts' | 'summerShortcuts'>;
const UPSTAIRS = /\b(boven|zolder|overloop|verdieping)|slaapkamer/i;
const below = (name: string) => isDownstairs(name) || /woonkamer|huiskamer/i.test(name);
/** Where an air conditioner hangs, short enough for inside a circle. */
export const spot = (name: string) => (below(name) ? 'onder' : UPSTAIRS.test(name) ? 'boven' : name.replace(/^airco\s+/i, '').slice(0, 6));

/**
 * The buttons that someone chose, and which of those only stand there in summer. As long as nobody did: the lamps, the
 * dishwasher, the air conditioner downstairs, and one upstairs only in summer.
 */
export function picks(devices: Device[], { shortcuts, summerShortcuts }: Chosen): { all: string[]; summer: string[] } {
  const list = possible(devices), known = (ids: string[]) => list.map((s) => s.id).filter((id) => ids.includes(id));
  if (shortcuts) { const all = known(shortcuts).slice(0, MOST); return { all, summer: all.filter((id) => summerShortcuts.includes(id)) }; }
  const aircos = list.filter((s) => s.kind === 'airco');
  const first = aircos.find((s) => below(s.name)) ?? (aircos.length === 1 ? aircos[0] : undefined);
  const above = aircos.filter((s) => s !== first && UPSTAIRS.test(s.name)).map((s) => s.id), all = list.filter((s) => s.kind !== 'airco' || s === first || above.includes(s.id)).map((s) => s.id).slice(0, MOST);
  return { all, summer: all.filter((id) => above.includes(id)) };
}

/** The buttons that stand on the first screen now. One for the summer also stands there in winter as long as the device is on, or nobody would know. */
export function chosen(devices: Device[], settings: Chosen, now: number): Shortcut[] {
  const { all, summer: only } = picks(devices, settings);
  return possible(devices).filter((s) => all.includes(s.id) && (summer(now) || !only.includes(s.id) || (!gone(s.device) && s.device.report.activity === 'on')));
}

/** What an air conditioner does when someone turns it on: cooling in summer and heating for the rest of the year, unless someone chose. */
export const aircoMode = (settings: Pick<Settings, 'aircoMode'>, now: number): AircoMode => settings.aircoMode ?? (summer(now) ? 'cooling' : 'heating');
