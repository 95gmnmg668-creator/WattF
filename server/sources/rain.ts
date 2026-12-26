import type { Place } from '../../shared/places.ts';
import { STEP } from '../../shared/rain.ts';
import { localHour } from '../../shared/time.ts';
import type { RainStep } from '../../shared/types.ts';

const MINUTE = 60_000, HALF_DAY = 12 * 60;
/** Someone who asks too late gets an old answer. */
const TOO_OLD = 30;

/** Lines such as "077|10:05": a value from 0 to 255, and the time here. 77 is 0.1 mm per hour, 109 is 1 mm. */
export function readRain(text: string, now: number): RainStep[] {
  const lines = text.trim().split(/\r?\n/).map((line) => /^(\d{1,3})\|(\d\d):(\d\d)$/.exec(line.trim()));
  if (lines.length < 12 || lines.some((l) => !l)) throw new Error('onverwacht antwoord van Buienradar');
  const first = lines[0]!, minute = Math.floor(now / MINUTE), here = Math.round(localHour(minute * MINUTE) * 60);
  // the answer has no date, so just before midnight 00:00 is a few minutes ahead
  const ahead = ((Number(first[2]) * 60 + Number(first[3]) - here + 3 * HALF_DAY) % (2 * HALF_DAY)) - HALF_DAY;
  if (Math.abs(ahead) > TOO_OLD) throw new Error('verouderd antwoord van Buienradar');
  // counted from the first line, so the change to summer time does not matter
  return lines.map((l, i) => { const value = Number(l![1]); return { start: (minute + ahead) * MINUTE + i * STEP, mm: value ? 10 ** ((value - 109) / 32) : 0 }; });
}

/** Rain in steps of five minutes for the next two hours, by Buienradar.nl. Free for non-commercial use, with its name: docs/weer.md. */
export async function fetchRain(place: Place, now = Date.now()): Promise<RainStep[]> {
  const res = await fetch(`https://gadgets.buienradar.nl/data/raintext?lat=${place.lat.toFixed(2)}&lon=${place.lon.toFixed(2)}`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`gadgets.buienradar.nl gaf status ${res.status}`);
  return readRain(await res.text(), now);
}
