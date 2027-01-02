import { localDate } from './time.ts';

export type Holiday = 'sinterklaas' | 'kerst' | 'pasen';

/** Easter Sunday as a day in UTC, by the calculation of Meeus, Jones and Butcher. */
function easter(year: number): number {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const h = (19 * a + b - d - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

const DAY = 86_400_000;

/** Which feast the drawing is decorated for at this moment. */
export function holidayAt(ms: number): Holiday | null {
  const [year, month, date] = localDate(ms).split('-').map(Number) as [number, number, number], day = Date.UTC(year, month - 1, date);
  // he arrives in the country on the first Saturday after the 11th of November
  const eleventh = Date.UTC(year, 10, 11), arrival = eleventh + (((6 - new Date(eleventh).getUTCDay() + 6) % 7) + 1) * DAY;
  if (day >= arrival && day <= Date.UTC(year, 11, 5)) return 'sinterklaas';
  if (day > Date.UTC(year, 11, 5) || day <= Date.UTC(year, 0, 6)) return 'kerst';
  // from Good Friday up to and including Easter Monday
  const sunday = easter(year);
  return day >= sunday - 2 * DAY && day <= sunday + DAY ? 'pasen' : null;
}
