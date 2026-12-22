/** Fixed price limits per kWh. Colour and size always mean the same amount, on every day. */
export interface Band { to: number; name: 'laag' | 'klein' | 'duur' | 'zeer-duur'; color: string; size: number }

export const BANDS: [Band, Band, Band, Band] = [
  { to: 0.4, name: 'laag', color: '#4fc47f', size: 6 },
  { to: 0.55, name: 'klein', color: '#ffd23f', size: 14 },
  { to: 0.8, name: 'duur', color: '#ff8a34', size: 24 },
  { to: Infinity, name: 'zeer-duur', color: '#ff3b30', size: 36 }
];

export const PEAK_FROM = BANDS[0].to;
export const bandOf = (price: number): Band => BANDS.find((b) => price < b.to) ?? BANDS[3];
