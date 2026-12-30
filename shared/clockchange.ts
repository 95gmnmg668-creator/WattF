import { HOUR, localHour, startOfDay } from './time.ts';

/** On the day before summer or winter time starts: what happens to the clock tonight. */
export function clockChangeOf(now: number): string | null {
  const hour = localHour(now);
  if (hour < 8 || hour >= 21) return null;
  // a day of 23 or 25 hours
  const change = (startOfDay(now, 2) - startOfDay(now, 1)) / HOUR - 24;
  if (!change) return null;
  return `Vannacht verandert de tijd. ${change > 0 ? 'De klok gaat een uur terug, dus je kunt een uur langer slapen.' : 'De klok gaat een uur vooruit, dus de nacht duurt een uur korter.'}`;
}
