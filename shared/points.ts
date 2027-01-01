import { HOUR, startOfDay } from './time.ts';

/** The chores that give a point: the bin outside, the bin back inside, the dishwasher emptied. */
export type Chore = 'bin' | 'back' | 'dishes';
export const CHORES = ['bin', 'back', 'dishes'] as const satisfies readonly Chore[];
export interface Point { id: number; name: string; chore: Chore; at: number; /** The day on which the bin is emptied, as YYYY-MM-DD. */ day?: string }
export interface Score { name: string; count: number }
export interface Points {
  /** Who can get a point, as typed in the settings. */
  names: string[];
  /** This week, from Monday. Everybody of the household, the most points first. */
  week: Score[];
  /** The points for the bin, ever. The most points first. */
  bins: Score[];
  /** Who has the most of those. null as long as nobody has enough of them. `since`: when the title came. */
  master: (Score & { since: number }) | null;
  /** The newest point for the bin, when it brought the title to someone else. `beat`: who had it before. `first`: the first time ever that this person beat someone. */
  crowned: { id: number; at: number; beat: string | null; first: boolean } | null;
  /** The points of this week, the newest first. */
  recent: (Point & { /** One more, for bringing the same bin out and in. */ bonus: boolean })[];
}

/** From this many points for the bin someone can be the master. */
export const ENOUGH = 5;

/** Midnight at the start of Monday. */
export function weekStart(now: number): number {
  const noon = new Date(startOfDay(now) + 12 * HOUR);
  return startOfDay(now, -((noon.getUTCDay() + 6) % 7));
}

export function pointsOf(all: Point[], names: string[], now: number): Points {
  // someone who left the household no longer counts, but gets everything back with the name
  const own = all.filter((p) => names.includes(p.name)), from = weekStart(now), bonus = bonuses(own), recent = own.filter((p) => p.at >= from).sort((a, b) => b.id - a.id).map((p) => ({ ...p, bonus: bonus.has(p.id) }));
  const week = names.map((name) => ({ name, count: recent.reduce((sum, p) => sum + (p.name !== name ? 0 : p.bonus ? 2 : 1), 0) })).sort((a, b) => b.count - a.count);
  return { names, week, ...race(own.filter((p) => p.chore !== 'dishes'), bonus, names), recent };
}

/** Goes through all points in the order in which they came. With as many each, whoever had the title keeps it. */
function race(points: Point[], bonus: Set<number>, names: string[]): Pick<Points, 'bins' | 'master' | 'crowned'> {
  const counts = new Map(names.map((name) => [name, 0])), winners = new Set<string>();
  let holder: { name: string; since: number } | null = null, crowned: Points['crowned'] = null;
  for (const p of [...points].sort((a, b) => a.id - b.id)) {
    const count = counts.get(p.name)! + (bonus.has(p.id) ? 2 : 1);
    counts.set(p.name, count);
    crowned = null;
    if (holder ? holder.name === p.name || count <= counts.get(holder.name)! : count < ENOUGH) continue;
    const beat: string | null = holder?.name ?? null;
    crowned = { id: p.id, at: p.at, beat, first: !!beat && !winners.has(p.name) };
    if (beat) winners.add(p.name);
    holder = { name: p.name, since: p.at };
  }
  const bins = names.map((name) => ({ name, count: counts.get(name)! })).sort((a, b) => b.count - a.count);
  return { bins, master: holder && { ...holder, count: counts.get(holder.name)! }, crowned };
}

/** The points for bringing a bin in, by whoever put the same one out. Without either of the two there is no bonus. */
function bonuses(all: Point[]): Set<number> {
  const found = new Map<string, number>();
  for (const p of all) {
    const key = `${p.name} ${p.day}`;
    if (p.day && p.chore === 'back' && !found.has(key) && all.some((q) => q.chore === 'bin' && q.day === p.day && q.name === p.name)) found.set(key, p.id);
  }
  return new Set(found.values());
}

const some = (n: number) => `${n} ${n === 1 ? 'punt' : 'punten'}`;

/** "Al 3 weken." Nothing in the first week. */
export function heldFor(since: number, now: number): string {
  const weeks = Math.floor((now - since) / (7 * 24 * HOUR)), months = Math.floor((now - since) / (30 * 24 * HOUR));
  return weeks < 1 ? '' : months >= 2 ? `Al ${months} maanden.` : weeks === 1 ? 'Al een week.' : `Al ${weeks} weken.`;
}

/** Who is closest to the master, and by how much. */
export function chase({ bins, master }: Points): string {
  const next = master && bins.find((b) => b.name !== master.name && b.count > 0);
  if (!master || !next) return '';
  const behind = master.count - next.count;
  return behind <= 0 ? `${next.name} heeft er net zoveel.` : behind <= CLOSE ? `${next.name} heeft nog maar ${some(behind)} achterstand.` : `${next.name} staat ${some(behind)} achter.`;
}

/** From this many points the title is close, for whoever wants it and for whoever has it. */
const CLOSE = 2;

/** What someone hears after a point for the bin, on the way to the title and as the master. */
export function cheer(points: Points, name: string, now: number): { title: string; text: string } {
  const { bins, master } = points;
  if (master?.name === name) {
    const next = bins.find((b) => b.name !== name), close = !!next && next.count > 0 && master.count - next.count <= CLOSE;
    return { title: close ? `Pas op je titel, ${name}.` : `Nog steeds klikomaster, ${name}.`, text: close ? chase(points) : [heldFor(master.since, now), chase(points)].filter(Boolean).join(' ') || 'Hou vol.' };
  }
  const need = (master ? master.count + 1 : ENOUGH) - bins.find((b) => b.name === name)!.count;
  return {
    title: need === 1 ? `Je bent er bijna, ${name}.` : need <= CLOSE ? `Je komt in de buurt, ${name}.` : `Punt voor ${name}.`,
    text: `Nog ${some(need)} en ${!master ? 'je bent klikomaster' : need === 1 ? `${master.name} is verslagen` : `je verslaat ${master.name}`}.`
  };
}
