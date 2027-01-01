import type { Device, Lamp, LampGroup, Report, Room, Settings } from './types.ts';

/** Kinds of rooms and zones in the Hue app that are outside the house. */
const GARDEN = new Set(['terrace', 'garden', 'driveway', 'carport', 'balcony', 'porch', 'barbecue', 'pool']);
export const isOutside = (name: string, kind?: string) => GARDEN.has(kind ?? '') || /\b(buiten|tuin|achtertuin|voortuin|terras|balkon|oprit|veranda|overkapping|carport)/i.test(name);

export const isDownstairs = (name: string, kind?: string) => kind === 'downstairs' || /\b(beneden|begane grond|downstairs)\b/i.test(name);
export const isUpstairs = (name: string) => /^(boven|bovenverdieping|upstairs)$/i.test(name.trim());
const isAttic = (name: string) => /\b(zolder|vliering|attic)/i.test(name);

/** The commands for all lamps of a floor together, next to the ids that the bridge gives to its own. */
export const DOWNSTAIRS = 'downstairs';
export const UPSTAIRS = 'upstairs';
export const ATTIC = 'attic';
export const OUTSIDE = 'outside';
export type Floor = typeof DOWNSTAIRS | typeof UPSTAIRS | typeof ATTIC | typeof OUTSIDE;
/** In the order of the screen. */
export const FLOORS: { id: Floor; name: string }[] = [{ id: DOWNSTAIRS, name: 'Beneden' }, { id: UPSTAIRS, name: 'Boven' }, { id: ATTIC, name: 'Zolder' }, { id: OUTSIDE, name: 'Buiten' }];
export const isFloor = (id: string): id is Floor => FLOORS.some((f) => f.id === id);

/** Rooms inside the house. */
export const indoors = (groups: LampGroup[]) => groups.filter((g) => g.type === 'room' && !g.outside);

/** Ids of the rooms downstairs before someone placed every room: what was picked in an earlier version, otherwise what a zone in the Hue app says. */
function downstairs(groups: LampGroup[], picked: string[] | null): string[] {
  const rooms = indoors(groups);
  if (picked) return rooms.filter((r) => picked.includes(r.id)).map((r) => r.id);
  // a zone for a few lamps downstairs can carry the name too, so the one with the most lamps counts
  const [zone] = groups.filter((g) => g.type === 'zone' && g.downstairs).sort((a, b) => b.lamps.length - a.lamps.length);
  return rooms.filter((r) => r.lamps.every((l) => zone?.lamps.includes(l))).map((r) => r.id);
}

/**
 * Puts every room on its floor. What someone chose in WattF wins from what the Hue app says, also about outside. A room
 * that nobody placed keeps no floor, unless its name or an earlier choice tells.
 */
export function placed(groups: LampGroup[], { floors, downstairs: picked }: Pick<Settings, 'floors' | 'downstairs'>): LampGroup[] {
  const all = groups.map((g): LampGroup => (g.type === 'room' && floors[g.id] ? { ...g, outside: floors[g.id] === OUTSIDE || undefined } : g));
  const below = Object.keys(floors).length ? [] : downstairs(all, picked);
  const guess = (g: LampGroup): Floor | undefined => (g.outside ? OUTSIDE : below.includes(g.id) ? DOWNSTAIRS : isAttic(g.name) ? ATTIC : below.length ? UPSTAIRS : undefined);
  return all.map((g) => { const floor = g.type === 'room' ? floors[g.id] ?? guess(g) : undefined; return floor ? { ...g, floor } : g; });
}

/** Ids of the lamps on a floor. A lamp in the hall that is also in a zone outside belongs outside. */
export function lampsOn(groups: LampGroup[], floor: Floor): string[] {
  const outside = new Set(groups.filter((g) => g.outside).flatMap((g) => g.lamps));
  return floor === OUTSIDE ? [...outside] : [...new Set(groups.filter((g) => g.floor === floor).flatMap((g) => g.lamps))].filter((l) => !outside.has(l));
}

/** The lamps in the house that have power, also in rooms that nobody placed on a floor. */
export function lampsInside({ groups = [], lamps = [] }: Report): Lamp[] {
  const outside = lampsOn(groups, OUTSIDE);
  return lamps.filter((l) => l.reachable && !outside.includes(l.id));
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
