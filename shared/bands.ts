/** Fixed price limits per kWh. A colour always means the same amount, on every day. */
export interface Band { to: number; name: 'laag' | 'klein' | 'duur' | 'zeer-duur'; color: string }

export const BANDS: [Band, Band, Band, Band] = [
  { to: 0.4, name: 'laag', color: '#4fc47f' },
  { to: 0.55, name: 'klein', color: '#ffd23f' },
  { to: 0.8, name: 'duur', color: '#ff8a34' },
  { to: Infinity, name: 'zeer-duur', color: '#ff3b30' }
];

export const PEAK_FROM = BANDS[0].to;
export const bandOf = (price: number): Band => BANDS.find((b) => price < b.to) ?? BANDS[3];

/** Thickness on the clock. Also on the same scale every day, so cheap hours differ a little and a peak stands out. */
export const sizeOf = (price: number) => Math.min(42, Math.max(5, 4 + price * 32));

/** Within the lowest band ordinary hours are lighter than cheap ones, so a day without peaks still shows what is coming. */
export const CHEAP_TO = 0.25;
export const colorOf = (price: number) => { const band = bandOf(price); return band === BANDS[0] && price >= CHEAP_TO ? '#b4d84c' : band.color; };
