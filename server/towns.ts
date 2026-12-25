import { PLACES, type Place } from '../shared/places.ts';
import towns from '../shared/towns.json' with { type: 'json' };

const all = towns as unknown as Record<string, [number, number]>;

/** The middle of a town, or null when nobody knows it. */
export function findPlace(name: string): Place | null {
  if (Object.hasOwn(PLACES, name)) return PLACES[name]!;
  return Object.hasOwn(all, name) ? { lat: all[name]![0], lon: all[name]![1] } : null;
}
