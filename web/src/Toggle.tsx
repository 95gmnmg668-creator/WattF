/** What someone just asked for, as long as the device has not confirmed it. */
export const going = (on: boolean) => (on ? 'Gaat aan' : 'Gaat uit');

/**
 * Turns over at the tap itself. `wish` is what was asked and is not confirmed yet: until then the switch stays in that
 * position, moves calmly and ignores every next tap. Without a wish it shows what the device reports.
 */
export function Toggle({ name, on, wish, able = true, tap }: { name: string; on: boolean; wish: boolean | null; able?: boolean; tap: (on: boolean) => void }) {
  const waits = wish != null;
  return <button type="button" className="toggle" role="switch" aria-label={name} aria-checked={wish ?? on} aria-busy={waits} aria-disabled={waits || undefined} disabled={!able && !waits} onClick={() => { if (!waits) tap(!on); }} />;
}
