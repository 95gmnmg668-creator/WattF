import { Body, HelioVector, Vector } from 'astronomy-engine';

const RAD = Math.PI / 180, KM = 149_597_870.7, YEAR = 365.25 * 86_400_000;
/** On this day Voyager 1 was exactly as far as light travels in a day. */
const DAY_OF_LIGHT = Date.parse('2026-11-18T00:00Z');
/**
 * Where they are in the sky, in degrees; in a whole life this hardly changes. Then the distance to the sun on that day and what is added every year,
 * in distances between the sun and the earth: they go straight on, and always equally fast.
 */
export const COURSES = {
  Voyager1: { ra: 258.7, dec: 12.3, far: 172.37, yearly: 3.57 },
  Voyager2: { ra: 302.8, dec: -59.7, far: 144.4, yearly: 3.219 }
};
export type Traveller = keyof typeof COURSES;

/** The distance to the sun, in distances between the sun and the earth. */
export const fromSun = (id: Traveller, date: number) => COURSES[id].far + ((date - DAY_OF_LIGHT) / YEAR) * COURSES[id].yearly;
/** The distance to the earth in kilometres. Not measured but reckoned on, good to about one part in two hundred. */
export function voyagerAt(id: Traveller, date: number): number {
  const at = new Date(date), e = HelioVector(Body.Earth, at), r = fromSun(id, date), { ra, dec } = COURSES[id], c = Math.cos(dec * RAD), v = new Vector(c * Math.cos(ra * RAD) * r, c * Math.sin(ra * RAD) * r, Math.sin(dec * RAD) * r, e.t);
  return Math.hypot(v.x - e.x, v.y - e.y, v.z - e.z) * KM;
}
