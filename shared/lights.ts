import type { LampGroup } from './types.ts';

/** Kinds of rooms and zones in the Hue app that are outside the house. */
const OUTSIDE = new Set(['terrace', 'garden', 'driveway', 'carport', 'balcony', 'porch', 'barbecue', 'pool']);
export const isOutside = (name: string, kind?: string) => OUTSIDE.has(kind ?? '') || /\b(buiten|tuin|achtertuin|voortuin|terras|balkon|oprit|veranda|overkapping|carport)/i.test(name);

export const isDownstairs = (name: string, kind?: string) => kind === 'downstairs' || /\b(beneden|begane grond|downstairs)\b/i.test(name);

/** The command that belongs to these rooms together, next to the ids that the bridge gives to its own. */
export const DOWNSTAIRS = 'downstairs';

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

/** Ids of the lamps in those rooms. A lamp that is also in a group outside is left alone. */
export function lampsOf(groups: LampGroup[], rooms: string[]): string[] {
  const outside = new Set(groups.filter((g) => g.outside).flatMap((g) => g.lamps));
  return [...new Set(groups.filter((g) => rooms.includes(g.id)).flatMap((g) => g.lamps))].filter((l) => !outside.has(l));
}
