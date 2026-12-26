// All timestamps are epoch milliseconds (UTC). Local time is only used for display and for "today".
export const ZONE = 'Europe/Amsterdam';
export const HOUR = 3_600_000;

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
});

function read(ms: number): number {
  const f: Record<string, number> = {};
  for (const p of parts.formatToParts(ms)) if (p.type !== 'literal') f[p.type] = Number(p.value);
  return Date.UTC(f.year!, f.month! - 1, f.day, f.hour, f.minute, f.second) - ms;
}

/** How far local time is ahead, per hour. Asking the system is slow, and the clock only ever changes on the hour. */
const ahead = new Map<number, number>();

const offset = (ms: number): number => {
  const hour = Math.floor(ms / HOUR) * HOUR;
  let found = ahead.get(hour);
  if (found === undefined) {
    found = read(hour);
    // enough for more than two years of hours
    if (ahead.size >= 20_000) ahead.clear();
    ahead.set(hour, found);
  }
  return found;
};

function fields(ms: number) {
  const d = new Date(ms + offset(ms));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() };
}

/** Local clock time as a fraction of hours, 17.5 for 17:30. */
export function localHour(ms: number): number {
  const f = fields(ms);
  return f.hour + f.minute / 60 + f.second / 3600;
}

/** Local date as YYYY-MM-DD. */
export function localDate(ms: number): string {
  const f = fields(ms);
  return `${f.year}-${String(f.month).padStart(2, '0')}-${String(f.day).padStart(2, '0')}`;
}

/** Local midnight, `days` after the local day that contains `ms`. Correct on days of 23 and 25 hours. */
export function startOfDay(ms: number, days = 0): number {
  const f = fields(ms);
  const wall = Date.UTC(f.year, f.month - 1, f.day + days);
  const guess = wall - offset(wall);
  return wall - offset(guess);
}

/** Another one every day, and the same one all day. */
export const ofTheDay = <T>(list: readonly T[], ms: number): T => list[Math.round(startOfDay(ms) / (24 * HOUR)) % list.length]!;

/** The next time after `ms` that the local clock shows `hour` o'clock. */
export function nextLocalHour(ms: number, hour: number): number {
  for (let t = Math.floor(ms / HOUR) * HOUR + HOUR; ; t += HOUR) if (Math.floor(localHour(t)) === hour) return t;
}
