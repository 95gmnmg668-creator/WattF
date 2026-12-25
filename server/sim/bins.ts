import type { BinDay } from '../../shared/bins.ts';
import { HOUR, localDate, startOfDay } from '../../shared/time.ts';

/** In the imagined household a bin is emptied every morning, so that the message can be seen on every evening. */
export const exampleBins = (now: number): BinDay[] => [0, 1].map((n) => ({ date: localDate(startOfDay(now, n) + HOUR), kinds: [n ? 'gft' : 'paper'] }));
