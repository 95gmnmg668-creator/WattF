import { localDate } from '../../shared/time.ts';

/** How long it takes until then, counted in nights. */
export function inDays(ms: number, now: number): string {
  const days = Math.round((Date.parse(localDate(ms)) - Date.parse(localDate(now))) / 86_400_000);
  return days < 1 ? 'vandaag' : days === 1 ? 'morgen' : days < 14 ? `over ${days} dagen` : new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', timeZone: 'Europe/Amsterdam' }).format(ms);
}
