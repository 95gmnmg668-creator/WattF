export interface Place { lat: number; lon: number }

/** Towns across the country to pick the weather from, so nobody has to give an address. */
export const PLACES: Record<string, Place> = Object.fromEntries((Object.entries({
  Alkmaar: [52.63, 4.75], Almere: [52.37, 5.22], Amersfoort: [52.16, 5.39], Amsterdam: [52.37, 4.9], Apeldoorn: [52.21, 5.97], Arnhem: [51.98, 5.91],
  Assen: [52.99, 6.56], Breda: [51.59, 4.78], 'Den Bosch': [51.69, 5.3], 'Den Haag': [52.08, 4.31], 'Den Helder': [52.96, 4.76], Deventer: [52.25, 6.16],
  Dordrecht: [51.81, 4.67], Eindhoven: [51.44, 5.48], Emmen: [52.79, 6.9], Enschede: [52.22, 6.89], Groningen: [53.22, 6.57], Haarlem: [52.38, 4.64],
  Heerenveen: [52.96, 5.92], Hoorn: [52.64, 5.06], Leeuwarden: [53.2, 5.79], Leiden: [52.16, 4.49], Lelystad: [52.52, 5.47], Maastricht: [50.85, 5.69],
  Middelburg: [51.5, 3.61], Nijmegen: [51.84, 5.86], Roosendaal: [51.53, 4.46], Rotterdam: [51.92, 4.48], Terneuzen: [51.34, 3.83], Tilburg: [51.56, 5.08],
  Utrecht: [52.09, 5.12], Venlo: [51.37, 6.17], Zwolle: [52.51, 6.09]
}) as [string, [number, number]][]).map(([name, [lat, lon]]) => [name, { lat, lon }]));
