/** Fixed price limits per kWh. Colour and size always mean the same amount, on every day. */
export interface Band { to: number; name: 'laag' | 'klein' | 'duur' | 'zeer-duur'; color: string; soft: string; size: number }

export const BANDS: [Band, Band, Band, Band] = [
  { to: 0.4, name: 'laag', color: '#4fc47f', soft: '#2b5a41', size: 14 },
  { to: 0.55, name: 'klein', color: '#ffd23f', soft: '#74622a', size: 32 },
  { to: 0.8, name: 'duur', color: '#ff8a34', soft: '#744526', size: 54 },
  { to: Infinity, name: 'zeer-duur', color: '#ff3b30', soft: '#742724', size: 78 }
];

export const PEAK_FROM = BANDS[0].to;
export const bandOf = (price: number): Band => BANDS.find((b) => price < b.to) ?? BANDS[3];
