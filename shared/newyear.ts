import { localDate, startOfDay } from './time.ts';

const MINUTE = 60_000;

/** The last minute of the year and the first of the next. `left` counts down in seconds, and is 0 or less once the new year is there. */
export function newYear(ms: number): { left: number; year: number } | null {
  for (const midnight of [startOfDay(ms), startOfDay(ms, 1)]) {
    const date = localDate(midnight);
    if (date.endsWith('-01-01') && ms >= midnight - MINUTE && ms < midnight + MINUTE) return { left: Math.ceil((midnight - ms) / 1000), year: Number(date.slice(0, 4)) };
  }
  return null;
}

/**
 * The clock of WattF, as known on another device. Every answer says between which two values the difference lies, and
 * together the answers narrow it down, so that all screens in the house reach midnight at the same moment.
 */
export class FarClock {
  private least = -Infinity;
  private most = Infinity;

  heard(theirs: number, asked: number, answered: number) {
    const least = Math.max(this.least, theirs - answered), most = Math.min(this.most, theirs - asked);
    // no overlap: one of the clocks was changed, so only the latest answer counts
    [this.least, this.most] = least <= most ? [least, most] : [theirs - answered, theirs - asked];
  }

  /** What it says there at this moment here. null before the first answer. */
  at(mine: number): number | null { return this.most === Infinity ? null : mine + (this.least + this.most) / 2; }
}
