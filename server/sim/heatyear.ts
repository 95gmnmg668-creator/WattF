import { monthAfter } from '../../shared/heatyear.ts';
import { localDate } from '../../shared/time.ts';
import type { HeatYear } from '../../shared/types.ts';

/** The imagined heating works as well as a year ago. Made up. */
export const exampleHeatYear = (now: number): HeatYear => ({ month: monthAfter(localDate(now).slice(0, 7), -1), kwh: 412, before: 398, share: 412 / 398 - 1, extra: 4, verdict: 'same', tell: false });
