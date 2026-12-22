import { HOUR, localHour, startOfDay } from '../time.ts';

const NAMES = ['twaalf', 'een', 'twee', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen', 'tien', 'elf'];

/** Amounts the way people say them: "28 cent", "1 euro 18". */
export function sayEuro(amount: number): string {
  const cents = Math.round(Math.abs(amount) * 100), euros = Math.floor(cents / 100), rest = cents % 100;
  if (cents < 1) return 'niets';
  if (!euros) return `${rest} cent`;
  return !rest ? `${euros} euro` : rest < 10 ? `${euros} euro en ${rest} cent` : `${euros} euro ${rest}`;
}

/** For savings, which are estimates anyway: above a euro nobody needs the last few cents. */
export const sayAbout = (amount: number) => sayEuro(Math.abs(amount) >= 1 ? Math.round(amount * 10) / 10 : amount);

/** "half zes", "kwart over tien" or "drie uur". The part of the day is added when it could be confused. */
export function sayTime(ms: number, now: number): string {
  const quarters = Math.round(localHour(ms) * 4) % 96, hour = Math.floor(quarters / 4), part = quarters % 4;
  const name = NAMES[(hour + (part >= 2 ? 1 : 0)) % 12]!, words = [`${name} uur`, `kwart over ${name}`, `half ${name}`, `kwart voor ${name}`][part]!;
  const tomorrow = startOfDay(now, 1), later = ms >= tomorrow;
  if (later && ms < tomorrow + 6 * HOUR) return `vannacht om ${words}`;
  const when = hour < 6 ? 'vannacht' : hour < 12 ? (later ? 'morgenochtend' : 'vanochtend') : hour < 18 ? (later ? 'morgenmiddag' : 'vanmiddag') : later ? 'morgenavond' : 'vanavond';
  return `${when} om ${words}`;
}

/** "vanmiddag van een uur tot vier uur". */
export const sayPeriod = (start: number, end: number, now: number) => `${sayTime(start, now).replace(' om ', ' van ')} tot ${sayTime(end, now).replace(/^.* om /, '')}`;

export function sayDegrees(c: number): string {
  const n = Math.round(c);
  return `${n < 0 ? 'min ' : ''}${Math.abs(n)} ${Math.abs(n) === 1 ? 'graad' : 'graden'}`;
}
