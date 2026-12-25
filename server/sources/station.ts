import { join } from 'node:path';
import { z } from 'zod';
import { ORBIT, usable, type Orbit } from '../../shared/station.ts';
import { readJson, writeSafely } from '../tokens.ts';

const HOUR = 3_600_000;
const orbit = z.object({ EPOCH: z.string().regex(/^\d{4}-\d\d-\d\dT[\d:.]+Z?$/), ...Object.fromEntries(ORBIT.map((name) => [name, z.coerce.number()])) as Record<(typeof ORBIT)[number], z.ZodCoercedNumber> });
const saved = z.object({ at: z.number(), orbit });

/** The first line names the columns, the second one is the space station. */
export function readOrbit(text: string): Orbit {
  const [names, values] = text.trim().split(/\r?\n/).map((line) => line.split(','));
  if (!names || !values || values.length !== names.length) throw new Error('CelesTrak gaf geen baan');
  const row = Object.fromEntries(names.map((name, i) => [name, values[i]])), found = orbit.safeParse(row);
  if (row.NORAD_CAT_ID !== '25544' || !found.success) throw new Error('CelesTrak gaf geen baan van het ISS');
  return found.data;
}

/** The orbit by CelesTrak.org. The question is the same for everybody: where you live is not in it. */
export async function fetchOrbit(): Promise<Orbit> {
  const res = await fetch('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=csv', { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`celestrak.org gaf status ${res.status}`);
  return readOrbit(await res.text());
}

/**
 * Keeps the orbit. It is only fetched when someone looks at the sky, and at most a few times a day: CelesTrak has a new
 * one every two hours at most and blocks who asks more often. After a mistake it also waits.
 */
export class StationKeeper {
  private known: z.infer<typeof saved> | null = null;
  private tried = -Infinity;
  private busy: Promise<void> | null = null;
  private path: string | null;
  private load: () => Promise<Orbit>;
  private clock: () => number;

  /** Without a directory nothing is kept, as in the example home. */
  constructor(dir: string | null, load = fetchOrbit, clock: () => number = Date.now) {
    this.path = dir && join(dir, 'station.json');
    this.load = load;
    this.clock = clock;
    const old = saved.safeParse(this.path ? readJson(this.path) : undefined);
    if (old.success) this.known = old.data;
  }

  async current(): Promise<Orbit | null> {
    const now = this.clock();
    if (now - (this.known?.at ?? -Infinity) > 8 * HOUR && now - this.tried > 2 * HOUR) this.busy ??= this.renew(now).finally(() => { this.busy = null; });
    await this.busy;
    return this.known && usable(this.known.orbit, now) ? this.known.orbit : null;
  }

  private async renew(now: number) {
    this.tried = now;
    try {
      this.known = { at: now, orbit: await this.load() };
      if (this.path) writeSafely(this.path, JSON.stringify(this.known));
    } catch (e) { console.warn(`Baan van het ISS: ${e instanceof Error ? e.message : String(e)}`); }
  }
}
