export interface Phase {
  /** Lit part of the disc, from 0 (new moon) to 1 (full moon). */
  lit: number;
  /** true between new moon and full moon, when the right side is lit in the Netherlands. */
  growing: boolean;
}

const J2000 = Date.UTC(2000, 0, 1, 12);
const sin = (degrees: number) => Math.sin((degrees * Math.PI) / 180);

/** Phase of the moon, after Meeus, Astronomical Algorithms, chapter 48. The largest terms are enough for a drawing. */
export function moonPhase(ms: number): Phase {
  const t = (ms - J2000) / 86_400_000 / 36_525;
  // mean elongation of the moon from the sun, and the mean anomalies of the sun and the moon
  const d = 297.85 + 445_267.1114 * t, sun = 357.529 + 35_999.0503 * t, moon = 134.963 + 477_198.8675 * t;
  const elongation = d + 6.289 * sin(moon) - 2.1 * sin(sun) + 1.274 * sin(2 * d - moon) + 0.658 * sin(2 * d) + 0.214 * sin(2 * moon) + 0.11 * sin(d);
  return { lit: (1 - Math.cos((elongation * Math.PI) / 180)) / 2, growing: (((elongation % 360) + 360) % 360) < 180 };
}
