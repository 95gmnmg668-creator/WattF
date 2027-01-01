import { localHour } from '../../shared/time.ts';
import { tripNotice, type Trip } from '../../shared/trips.ts';
import type { Trips } from '../../shared/types.ts';

const nowhere = { name: '', lat: 0, lon: 0 };
/** The person does not exist, and has to be at work at 08:30 every day. */
const TRIP: Trip = { id: 1, name: 'Robin', from: nowhere, to: nowhere, via: [], times: { 1: 510, 2: 510, 3: 510, 4: 510, 5: 510, 6: 510, 7: 510 }, usual: 28 * 60 };

/** The road of the imagined household: every morning it gets busy from 07:20 on. `gone` is the day on which someone tapped. */
export const exampleTrips = (now: number, gone: boolean): Trips => {
  const hour = localHour(now), seconds = (hour < 7.33 ? 34 : 40) * 60, notice = gone ? null : tripNotice(TRIP, { at: now, seconds, usual: TRIP.usual }, now);
  return { key: false, list: [], notices: notice ? [notice] : [] };
};
