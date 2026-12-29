/**
 * Measures how much one appliance takes, by looking for the moment it is switched on and off again in the power of the
 * whole house. Two steps of the same size, one up and one down, are most likely that appliance. A single step may have
 * been anything.
 */

const MINUTE = 60_000;
/** Readings in a row, before and after a step, and those in between in which the power may still be moving. */
const SIDE = 4, BETWEEN = 2;
/** Smaller steps cannot be told apart from everything else that goes on in a house. */
export const SMALLEST = 20;
/** Without readings for this long, nobody knows what switched in the meantime. */
const HOLE = 30_000;
/** On and off further apart are more likely something else, such as a fridge. */
const PAIR = 10 * MINUTE;

interface Step { phase: number; at: number; watts: number }
export interface Measured { /** What it takes while it is on. */ watts: number; /** Seen both going on and off. */ sure: boolean; from: number; /** null while it is on. */ to: number | null }

const middle = (list: number[]) => { const s = [...list].sort((a, b) => a - b), half = s.length >> 1; return s.length % 2 ? s[half]! : (s[half - 1]! + s[half]!) / 2; };
/** How much it changes per reading. */
const slopeOf = (list: number[]) => { const half = (list.length - 1) / 2; return list.reduce((n, w, i) => n + (i - half) * w, 0) / list.reduce((n, _, i) => n + (i - half) ** 2, 0); };
/** How far the readings are from a line with that slope. */
const offLine = (list: number[], slope: number) => { const flat = list.map((w, i) => w - i * slope), m = middle(flat); return Math.max(...flat.map((w) => Math.abs(w - m))); };
const alike = (a: number, b: number) => Math.abs(a - b) <= Math.max(6, 0.15 * Math.max(a, b));

export class Measuring {
  private readings: { at: number; watts: number[] }[] = [];
  private steps: Step[] = [];

  add(at: number, watts: number[]) {
    const before = this.readings.at(-1);
    if (before && (at - before.at > HOLE || watts.length !== before.watts.length)) { this.readings = []; this.steps = []; }
    this.readings = [...this.readings.slice(1 - 2 * SIDE - BETWEEN), { at, watts }];
    if (this.readings.length < 2 * SIDE + BETWEEN) return;
    const own = watts.flatMap((_, phase): Step[] => {
      const list = this.readings.map((r) => r.watts[phase]!), old = list.slice(0, SIDE), now = list.slice(-SIDE), a = middle(old), b = middle(now);
      const noise = Math.max(...old.map((w) => Math.abs(w - a)), ...now.map((w) => Math.abs(w - b)));
      // a heat pump that slowly takes more or less does so before and after a step just the same
      const slopes = [slopeOf(old), slopeOf(now)] as const, steady = slopes[0] * slopes[1] > 0 && Math.max(offLine(old, slopes[0]), offLine(now, slopes[1])) < 0.5 * noise;
      const drift = steady ? ((slopes[0] + slopes[1]) / 2) * (SIDE + BETWEEN) : 0, step = b - a - drift;
      if (Math.abs(step) < Math.max(SMALLEST * 0.8, 3 * noise, 1.5 * Math.abs(drift))) return [];
      const start = (this.readings.find((r) => Math.abs(r.watts[phase]! - a) > Math.abs(step) / 2) ?? this.readings[SIDE]!).at;
      // the same step as a moment ago
      const last = this.steps.findLast((s) => s.phase === phase);
      return last && this.readings[0]!.at < last.at ? [] : [{ phase, at: start, watts: step }];
    });
    this.steps.push(...own);
  }

  /** Whether it knows well enough what the house takes now, to see a step. */
  get ready() { return this.readings.length >= SIDE; }

  /** What is known about whatever was switched after this moment. null as long as nothing stood out. */
  result(since: number): Measured | null {
    const steps = this.steps.filter((s) => s.at >= since);
    // something big may take power from several phases, and switches them all at once
    const whole = (s: Step) => steps.filter((o) => Math.sign(o.watts) === Math.sign(s.watts) && Math.abs(o.at - s.at) <= 10_000 && (o === s || Math.min(Math.abs(o.watts), Math.abs(s.watts)) > 300)).reduce((n, o) => n + Math.abs(o.watts), 0);
    const pairs = steps.flatMap((on) => {
      const off = on.watts > 0 && steps.find((s) => s.phase === on.phase && s.at > on.at && s.at - on.at <= PAIR && s.watts < 0 && alike(on.watts, -s.watts));
      return off ? [{ watts: (whole(on) + whole(off)) / 2, sure: true, from: on.at, to: off.at }] : [];
    });
    // small steps are seen everywhere, so the biggest pair is most likely the one that was asked for
    if (pairs.length) return pairs.reduce((a, b) => (b.watts > a.watts ? b : a));
    const rise = steps.filter((s) => s.watts > 0).sort((a, b) => b.watts - a.watts)[0];
    if (!rise) return null;
    const fall = steps.find((s) => s.phase === rise.phase && s.at > rise.at && s.watts < -0.5 * rise.watts);
    return { watts: whole(rise), sure: false, from: rise.at, to: fall?.at ?? null };
  }
}
