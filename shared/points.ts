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
  /** Who has the most points for the bin, ever. null as long as nobody has enough of them. */
  master: Score | null;
  /** The newest point for the bin, when it brought the title to someone else. `beat`: who had it before. */
  crowned: { id: number; at: number; beat: string | null } | null;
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
  const bins = own.filter((p) => p.chore !== 'dishes'), newest = bins.reduce<Point | null>((a, p) => (a && a.id > p.id ? a : p), null);
  const master = masterOf(bins, names), before = masterOf(bins.filter((p) => p !== newest), names);
  const crowned = newest && master && master.name === newest.name && before?.name !== master.name ? { id: newest.id, at: newest.at, beat: before?.name ?? null } : null;
  return { names, week, master, crowned, recent };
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

/** With as many each, whoever got there first keeps the title. */
function masterOf(bins: Point[], names: string[]): Score | null {
  const bonus = bonuses(bins), all = names.map((name) => { const mine = bins.filter((p) => p.name === name); return { name, count: mine.length + mine.filter((p) => bonus.has(p.id)).length, last: Math.max(...mine.map((p) => p.id)) }; });
  const [best] = all.filter((s) => s.count >= ENOUGH).sort((a, b) => b.count - a.count || a.last - b.last);
  return best ? { name: best.name, count: best.count } : null;
}
