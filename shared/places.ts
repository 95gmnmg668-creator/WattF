export interface Place { lat: number; lon: number }

/** The larger towns. They keep the names people use, also where the official one differs, and come first in a search. */
export const PLACES: Record<string, Place> = Object.fromEntries((Object.entries({
  Alkmaar: [52.63, 4.75], Almere: [52.37, 5.22], Amersfoort: [52.16, 5.39], Amsterdam: [52.37, 4.9], Apeldoorn: [52.21, 5.97], Arnhem: [51.98, 5.91],
  Assen: [52.99, 6.56], Breda: [51.59, 4.78], 'Den Bosch': [51.69, 5.3], 'Den Haag': [52.08, 4.31], 'Den Helder': [52.96, 4.76], Deventer: [52.25, 6.16],
  Dordrecht: [51.81, 4.67], Eindhoven: [51.44, 5.48], Emmen: [52.79, 6.9], Enschede: [52.22, 6.89], Groningen: [53.22, 6.57], Haarlem: [52.38, 4.64],
  Heerenveen: [52.96, 5.92], Hoorn: [52.64, 5.06], Leeuwarden: [53.2, 5.79], Leiden: [52.16, 4.49], Lelystad: [52.52, 5.47], Maastricht: [50.85, 5.69],
  Middelburg: [51.5, 3.61], Nijmegen: [51.84, 5.86], Roosendaal: [51.53, 4.46], Rotterdam: [51.92, 4.48], Terneuzen: [51.34, 3.83], Tilburg: [51.56, 5.08],
  Utrecht: [52.09, 5.12], Venlo: [51.37, 6.17], Zwolle: [52.51, 6.09]
}) as [string, [number, number]][]).map(([name, [lat, lon]]) => [name, { lat, lon }]));

export interface Town extends Place { name: string; municipality: string; province: string }

/** Official names of towns that most people call something else. */
const OFFICIAL: Record<string, string> = { "'s-Gravenhage": 'Den Haag', "'s-Hertogenbosch": 'Den Bosch' };
const near = (a: Place, b: Place) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * 0.62) < 0.1;

/** One name per town. Towns that share a name get their province with it, and their municipality where that is not enough. */
export function nameTowns(towns: Town[]): Record<string, [number, number]> {
  const named: Record<string, [number, number]> = {};
  const groups = Map.groupBy(towns, (t) => OFFICIAL[t.name] ?? t.name);
  for (const [name, same] of [...groups].sort(([a], [b]) => a.localeCompare(b, 'nl'))) {
    const large = PLACES[name], known = large && same.find((t) => near(t, large));
    for (const t of same) {
      const twins = same.filter((o) => o !== known && o.province === t.province).length > 1;
      const label = same.length === 1 || t === known ? name : `${name} (${twins ? t.municipality : t.province})`;
      if (named[label]) throw new Error(`${label} komt twee keer voor`);
      named[label] = [t.lat, t.lon];
    }
  }
  return named;
}

/** Without accents, capitals, hyphens and apostrophes, so "s gravenzande" finds 's-Gravenzande. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f'’‘`]/g, '').replace(/[-\s]+/g, ' ').trim().toLowerCase();

/** The towns that fit what someone typed, the most likely first. */
export function searchTowns(names: string[], text: string, most: number): string[] {
  const wanted = plain(text);
  if (!wanted) return [];
  const alias = Object.entries(OFFICIAL).filter(([official]) => plain(official).startsWith(wanted)).map(([, name]) => name);
  const rank = (name: string) => {
    const own = plain(name), bare = own.replace(/ \(.*/, '');
    if (bare === wanted) return 0;
    if (own.startsWith(wanted) || alias.includes(name)) return Object.hasOwn(PLACES, name) ? 1 : 2;
    return own.includes(` ${wanted}`) ? 3 : own.includes(wanted) ? 4 : null;
  };
  return names.flatMap((name) => { const at = rank(name); return at == null ? [] : [{ name, at }]; })
    .sort((a, b) => a.at - b.at || a.name.length - b.name.length || a.name.localeCompare(b.name, 'nl')).slice(0, most).map((x) => x.name);
}
