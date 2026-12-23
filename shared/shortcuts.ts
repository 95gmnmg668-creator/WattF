import { DOWNSTAIRS, indoors, isDownstairs } from './lights.ts';
import { localDate } from './time.ts';
import type { AircoMode, Device, Settings } from './types.ts';

/** More does not fit calmly on the first screen. */
export const MOST = 3;

/** A round button on the first screen. The id is that of the device, or of the lamps downstairs together. */
export interface Shortcut { id: string; kind: 'lamps' | 'dishwasher' | 'airco'; name: string; device: Device }

/** Everything that someone may operate with one button, in the order of the screen. */
export function possible(devices: Device[]): Shortcut[] {
  const of = (kind: Shortcut['kind'], found: Device[]) => found.map((device) => ({ id: kind === 'lamps' ? DOWNSTAIRS : device.id, kind, name: kind === 'lamps' ? 'Lampen beneden' : device.name, device }));
  return [
    ...of('lamps', devices.filter((d) => d.control && d.report.lamps && indoors(d.report.groups ?? []).length > 1).slice(0, 1)),
    ...of('dishwasher', devices.filter((d) => d.control?.start)),
    ...of('airco', devices.filter((d) => d.kind === 'airco' && d.control))
  ];
}

/** The buttons that someone chose. As long as nobody did: the lamps, the dishwasher and the air conditioner downstairs. */
export function chosen(devices: Device[], picked: string[] | null): Shortcut[] {
  const all = possible(devices), aircos = all.filter((s) => s.kind === 'airco');
  if (picked) return all.filter((s) => picked.includes(s.id)).slice(0, MOST);
  const below = aircos.find((s) => isDownstairs(s.name) || /woonkamer|huiskamer/i.test(s.name)) ?? (aircos.length === 1 ? aircos[0] : undefined);
  return all.filter((s) => s.kind !== 'airco' || s === below).slice(0, MOST);
}

/** What an air conditioner does when someone turns it on: cooling from May to September and heating for the rest of the year, unless someone chose. */
export function aircoMode(settings: Pick<Settings, 'aircoMode'>, now: number): AircoMode {
  const month = Number(localDate(now).slice(5, 7));
  return settings.aircoMode ?? (month >= 5 && month <= 9 ? 'cooling' : 'heating');
}
