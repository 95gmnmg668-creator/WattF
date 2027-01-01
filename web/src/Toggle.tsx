import type { Command } from '../../shared/types.ts';

/** What someone just asked for, as long as the device has not confirmed it. */
export const going = (on: boolean) => (on ? 'Gaat aan' : 'Gaat uit');

/** Longer than a bridge or a television takes. After that nothing follows any more, for example because WattF restarted. */
const PENDING = 20_000;
export const waits = (last: Command | null | undefined, now: number) => !!last && (last.status === 'requested' || last.status === 'sent') && now - last.at < PENDING;

/**
 * Turns over at the tap itself. `wish` is what was asked and is not confirmed yet: until then the switch stays in that
 * position, moves calmly and ignores every next tap. Without a wish it shows what the device reports.
 With
 * `stops` it may already be turned off while it still turns on.
 */
export function Toggle({ name, on, wish, able = true, stops = false, tap }: { stops?: boolean; name: string; on: boolean; wish: boolean | null; able?: boolean; tap: (on: boolean) => void }) {
  const waits = wish != null, still = waits && !(stops && wish);
  return <button type="button" className="toggle" role="switch" aria-label={name} aria-checked={wish ?? on} aria-busy={waits} aria-disabled={still || undefined} disabled={!able && !waits} onClick={() => { if (!still) tap(!(wish ?? on)); }} />;
}
