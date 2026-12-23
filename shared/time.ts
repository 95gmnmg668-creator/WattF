// All timestamps are epoch milliseconds (UTC). Local time is only used for display and for "today".
export const ZONE = 'Europe/Amsterdam';
export const HOUR = 3_600_000;

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
});

function fields(ms: number) {
  const f: Record<string, number> = {};
  for (const p of parts.formatToParts(ms)) if (p.type !== 'literal') f[p.type] = Number(p.value);
  return f as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

const offset = (ms: number) => {
  const f = fields(ms);
  return Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second) - Math.floor(ms / 1000) * 1000;
};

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
