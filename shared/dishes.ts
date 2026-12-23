import { HOUR, localHour } from './time.ts';

export type Mood = 'blij' | 'neutraal' | 'boos' | 'woest';

/** From this many hours of waiting, not counting the night. */
const STEPS: [number, Mood][] = [[4, 'woest'], [2, 'boos'], [1, 'neutraal'], [0, 'blij']];
const STEP = HOUR / 12;
const isNight = (ms: number) => localHour(ms) >= 23 || localHour(ms) < 7;

/** The longer clean dishes wait, the angrier the dishwasher looks. At night nobody has to empty it: the time stands still, and so does the anger. */
export function moodOf(since: number, now: number): Mood {
  let waited = 0;
  for (let at = since; at + STEP <= now && waited < 4 * HOUR; at += STEP) if (!isNight(at)) waited += STEP;
  const mood = STEPS.find(([hours]) => waited >= hours * HOUR)![1];
  return isNight(now) && mood !== 'blij' ? 'neutraal' : mood;
}
