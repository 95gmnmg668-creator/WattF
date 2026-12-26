import type { Device, LampGroup, Room } from './types.ts';

/** Kinds of rooms and zones in the Hue app that are outside the house. */
const OUTSIDE = new Set(['terrace', 'garden', 'driveway', 'carport', 'balcony', 'porch', 'barbecue', 'pool']);
export const isOutside = (name: string, kind?: string) => OUTSIDE.has(kind ?? '') || /\b(buiten|tuin|achtertuin|voortuin|terras|balkon|oprit|veranda|overkapping|carport)/i.test(name);

export const isDownstairs = (name: string, kind?: string) => kind === 'downstairs' || /\b(beneden|begane grond|downstairs)\b/i.test(name);
export const isUpstairs = (name: string) => /^(boven|bovenverdieping|upstairs)$/i.test(name.trim());

/** The command that belongs to these rooms together, next to the ids that the bridge gives to its own. */
export const DOWNSTAIRS = 'downstairs';
export const UPSTAIRS = 'upstairs';
export type Floor = typeof DOWNSTAIRS | typeof UPSTAIRS;
export const isFloor = (id: string): id is Floor => id === DOWNSTAIRS || id === UPSTAIRS;

/** Rooms that can be downstairs. What is outside never takes part. */
export const indoors = (groups: LampGroup[]) => groups.filter((g) => g.type === 'room' && !g.outside);

/** Ids of the rooms downstairs: what someone picked, otherwise what a zone in the Hue app says. null when nobody knows. */
export function downstairs(groups: LampGroup[], picked: string[] | null): string[] | null {
  const rooms = indoors(groups);
  if (picked) return rooms.filter((r) => picked.includes(r.id)).map((r) => r.id);
  // a zone for a few lamps downstairs can carry the name too, so the one with the most lamps counts
  const [zone] = groups.filter((g) => g.type === 'zone' && g.downstairs).sort((a, b) => b.lamps.length - a.lamps.length), inZone = rooms.filter((r) => r.lamps.every((l) => zone?.lamps.includes(l)));
  return inZone.length ? inZone.map((r) => r.id) : null;
}

/** Ids of the rooms on a floor. Upstairs is every room in the house that is not downstairs. null when nobody knows, or when nothing is there. */
export function floor(groups: LampGroup[], picked: string[] | null, which: Floor): string[] | null {
  const below = downstairs(groups, picked);
  if (which === DOWNSTAIRS || !below?.length) return below;
  const above = indoors(groups).filter((r) => !below.includes(r.id)).map((r) => r.id);
  return above.length ? above : null;
}

/** Ids of the lamps in those rooms. A lamp that is also in a group outside is left alone. */
export function lampsOf(groups: LampGroup[], rooms: string[]): string[] {
  const outside = new Set(groups.filter((g) => g.outside).flatMap((g) => g.lamps));
  return [...new Set(groups.filter((g) => rooms.includes(g.id)).flatMap((g) => g.lamps))].filter((l) => !outside.has(l));
}

/** A room outside the house. Without groups, when WattF may only look, the name is all there is. */
export const isOutsideRoom = (room: Room, groups?: LampGroup[]) => groups?.find((g) => g.id === room.id)?.outside ?? isOutside(room.name);

/** What burns by the last answer of the lamps: how many rooms in the house, and whether there is light outside. */
export function burning(devices: Device[]): { rooms: number; outside: boolean } {
  let rooms = 0, outside = false;
  for (const { kind, availability, report } of devices) {
    if (kind !== 'lights' || availability !== 'live') continue;
    const { groups, lamps = [] } = report, garden = new Set(groups?.filter((g) => g.outside).flatMap((g) => g.lamps)), lit = lamps.filter((l) => l.on).map((l) => l.id);
    outside ||= lit.some((l) => garden.has(l));
    for (const room of report.rooms ?? []) {
      if (!room.on) continue;
      const own = groups?.find((g) => g.id === room.id)?.lamps.filter((l) => lit.includes(l)) ?? [];
      if (isOutsideRoom(room, groups)) outside = true;
      // a lamp at the front door can be in the hall and in a zone outside
      else if (!own.length || own.some((l) => !garden.has(l))) rooms++;
    }
  }
  return { rooms, outside };
}
