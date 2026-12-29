import { Body, Equator, Horizon, Illumination, MoonPhase, SearchAltitude } from 'astronomy-engine';
import { biteAt, bodyOf, shadowOn, type Happening } from '../../shared/almanac.ts';
import { HERE, type Name } from '../../shared/heavens.ts';
import { HOUR } from '../../shared/time.ts';
import { MAPS, paint, pixels, RING_MAP, type Look, type Pixels } from './Globe.tsx';

const RAD = Math.PI / 180, DAY = 24 * HOUR, TURN = Math.PI * 2;
const GLOW: Partial<Record<Name, string>> = { Venus: '255,246,220', Jupiter: '255,232,196', Mars: '255,164,110', Saturnus: '250,224,170', Mercurius: '235,220,205' };

/** How the ball looks at that moment: which part is lit, and from which side. */
export function lookOf(name: Name, ms: number): Look {
  const at = new Date(ms), { phase_fraction: lit, ring_tilt: tilt } = Illumination(bodyOf(name), at);
  if (name === 'Maan') return { name, lit, right: MoonPhase(at) < 180, tilt: 0 };
  const ra = Equator(bodyOf(name), at, HERE, true, true).ra;
  return { name, lit, right: (ra - Equator(Body.Sun, at, HERE, true, true).ra + 24) % 24 < 12, tilt: tilt ?? 0 };
}

/** What the small round window is about. */
export const captionOf = ({ kind }: Happening) => (kind === 'opposition' ? 'Door een telescoop' : kind === 'solar' ? 'Door een eclipsbril' : kind === 'season' ? 'De weg van de zon hier' : kind === 'apsis' ? 'Zo groot lijkt de zon' : 'Vanaf hier gezien');

/** Draws what you see from the Netherlands at that moment, on a square of `s` dots. */
export async function windowOn(c: CanvasRenderingContext2D, happening: Happening): Promise<(ms: number, s: number, seconds: number) => void> {
  const { kind, about, peak, evening, shower } = happening, maps = new Map<Name, Pixels>(), rings = about.includes('Saturnus') ? await pixels(RING_MAP) : null;
  await Promise.all(about.map(async (n) => { maps.set(n, await pixels(MAPS[n])); }));
  const made = new Map<string, HTMLCanvasElement>();
  /** The real picture of it, made once for every way it looks. */
  function ball(look: Look, r: number, x: number, y: number) {
    const lit = Math.round(look.lit * 200) / 200, wide = Math.max(2, Math.round(r * (look.name === 'Saturnus' ? 2.32 : 1.04))), key = `${look.name}${lit}${look.right}${Math.round(r)}`;
    let found = made.get(key);
    if (!found) {
      found = Object.assign(document.createElement('canvas'), { width: wide * 2, height: Math.max(2, Math.round(r * 1.04) * 2) });
      const image = new ImageData(found.width, found.height);
      paint(image, maps.get(look.name)!, look.name === 'Saturnus' ? rings : null, r, { ...look, lit });
      found.getContext('2d')!.putImageData(image, 0, 0);
      if (made.size > 260) made.clear();
      made.set(key, found);
    }
    c.drawImage(found, x - found.width / 2, y - found.height / 2);
  }
  function light(name: Name, x: number, y: number, r: number) {
    const g = c.createRadialGradient(x, y, 0, x, y, r * 3.6), tint = GLOW[name] ?? '255,255,255';
    g.addColorStop(0, `rgba(${tint},1)`); g.addColorStop(0.2, `rgba(${tint},.95)`); g.addColorStop(0.36, `rgba(${tint},.25)`); g.addColorStop(1, `rgba(${tint},0)`);
    c.fillStyle = g;
    c.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
  }
  const night = (s: number, top = '#070b16', low = '#131b30') => { const g = c.createLinearGradient(0, 0, 0, s); g.addColorStop(0, top); g.addColorStop(1, low); c.fillStyle = g; c.fillRect(0, 0, s, s); };
  const words = (text: string, s: number, y: number) => { c.fillStyle = 'rgba(255,255,255,.85)'; c.font = `600 ${s * 0.082}px "Inter Variable", sans-serif`; c.textAlign = 'center'; c.fillText(text, s / 2, y); };

  if (kind === 'lunar') return (ms, s) => {
    const r = s * 0.27, { x, y, inner, outer, size } = shadowOn(ms), k = r / size, cx = s / 2 + x * k, cy = s / 2 + y * k;
    night(s);
    ball({ name: 'Maan', lit: 1, right: true, tilt: 0 }, r, s / 2, s / 2);
    c.save();
    c.beginPath(); c.arc(s / 2, s / 2, r, 0, TURN); c.clip();
    const g = c.createRadialGradient(cx, cy, inner * k * 0.97, cx, cy, outer * k);
    g.addColorStop(0, 'rgba(4,4,8,.55)'); g.addColorStop(0.3, 'rgba(4,4,8,.28)'); g.addColorStop(1, 'rgba(4,4,8,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    // the shadow colours the moon, and the seas stay visible in it
    const u = c.createRadialGradient(cx, cy, 0, cx, cy, inner * k);
    u.addColorStop(0, 'rgb(190,78,40)'); u.addColorStop(0.8, 'rgb(222,112,66)'); u.addColorStop(0.97, 'rgb(150,100,90)'); u.addColorStop(1, 'rgb(255,255,255)');
    c.globalCompositeOperation = 'multiply'; c.fillStyle = u; c.beginPath(); c.arc(cx, cy, inner * k, 0, TURN); c.fill();
    c.restore();
  };
  if (kind === 'solar') return (ms, s) => {
    const r = s * 0.27, { x, y, size } = biteAt(ms);
    c.fillStyle = '#05060a'; c.fillRect(0, 0, s, s);
    ball({ name: 'Zon', lit: 1, right: true, tilt: 0 }, r, s / 2, s / 2);
    c.fillStyle = '#05060a'; c.beginPath(); c.arc(s / 2 + x * r, s / 2 - y * r, size * r, 0, TURN); c.fill();
  };
  if (kind === 'full') return (ms, s) => { night(s); const near = 384_400 / away(Body.Moon, ms); ball(lookOf('Maan', ms), Math.round(s * 0.29 * near), s / 2, s / 2); };
  if (kind === 'meeting') {
    const place = (name: Name, ms: number) => { const { ra, dec } = Equator(bodyOf(name), new Date(ms), HERE, true, true); return { ra: ra * 15, dec }; };
    const at = about.map((n) => place(n, peak)), mid = { ra: at[0]!.ra + at.reduce((sum, p) => sum + (((p.ra - at[0]!.ra + 540) % 360) - 180), 0) / at.length, dec: at.reduce((sum, p) => sum + p.dec, 0) / at.length };
    const field = about[0] === 'Maan' ? Math.max(6, (happening.apart ?? 2) * 2.4) : 12;
    return (ms, s) => {
      night(s);
      const k = s / field;
      for (const name of [...about].reverse()) {
        // east is on the left when you look to the south
        const p = place(name, ms), x = s / 2 - (((p.ra - mid.ra + 540) % 360) - 180) * Math.cos(mid.dec * RAD) * k, y = s / 2 - (p.dec - mid.dec) * k;
        if (x < -s || x > 2 * s || y < -s || y > 2 * s) continue;
        if (name === 'Maan') ball(lookOf(name, ms), Math.round(0.26 * k), x, y); else light(name, x, y, s * (name === 'Venus' ? 0.026 : name === 'Jupiter' ? 0.022 : 0.016));
      }
    };
  }
  if (kind === 'opposition') { const name = about[0]!, body = bodyOf(name), least = away(body, peak); return (ms, s) => { night(s, '#04060c', '#04060c'); ball({ ...lookOf(name, ms) }, Math.max(2, Math.round(s * (name === 'Saturnus' ? 0.165 : 0.33) * (least / away(body, ms)) * 2) / 2), s / 2, s / 2); }; }
  if (kind === 'elongation') {
    const body = bodyOf(about[0]!), days = new Map<number, { x: number; y: number } | null>();
    /** Every day at the same moment: when the sun is just as far below the horizon. */
    const on = (day: number) => {
      if (!days.has(day)) {
        const from = day * DAY + (evening ? 11 : 0) * HOUR, t = SearchAltitude(Body.Sun, HERE, evening ? -1 : 1, new Date(from), 1, -6);
        const seen = (b: Body) => { const e = Equator(b, t!, HERE, true, true); return Horizon(t!, HERE, e.ra, e.dec, 'normal'); };
        if (t) { const p = seen(body), sun = seen(Body.Sun); days.set(day, { x: ((p.azimuth - sun.azimuth + 540) % 360) - 180, y: p.altitude }); } else days.set(day, null);
      }
      return days.get(day);
    };
    return (ms, s) => {
      const k = s / 62, ground = s * 0.8, sunX = s * (evening ? 0.78 : 0.22), g = c.createLinearGradient(0, 0, 0, ground);
      g.addColorStop(0, '#0d1630'); g.addColorStop(0.6, '#3b4668'); g.addColorStop(1, '#d98a52');
      c.fillStyle = g; c.fillRect(0, 0, s, s);
      const day = Math.round(ms / DAY), spot = (d: number) => { const p = on(d); return p && { x: sunX + p.x * k, y: ground - p.y * k }; };
      c.fillStyle = 'rgba(255,255,255,.4)';
      const step = about[0] === 'Venus' ? 10 : 3;
      for (let i = -13; i <= 13; i++) { const p = spot(Math.round(peak / DAY) + i * step); if (p && p.y < ground) { c.beginPath(); c.arc(p.x, p.y, s * 0.006, 0, TURN); c.fill(); } }
      const p = spot(day);
      if (p) light(about[0]!, p.x, p.y, s * 0.026);
      c.fillStyle = '#0c1019'; c.fillRect(0, ground, s, s);
      words(evening ? 'west' : 'oost', s, s * 0.9);
    };
  }
  if (kind === 'season') {
    const lat = 52.1 * RAD;
    return (ms, s) => {
      const k = s / 300, ground = s * 0.7, day = c.createLinearGradient(0, 0, 0, ground);
      day.addColorStop(0, '#24508c'); day.addColorStop(1, '#8fb4d8');
      c.fillStyle = day; c.fillRect(0, 0, s, s);
      /** The height of the sun at every hour of that day. */
      const arc = (dec: number, color: string, thick: number) => {
        c.strokeStyle = color; c.lineWidth = thick; c.beginPath();
        for (let h = -180; h <= 180; h += 4) { const a = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h * RAD)), az = Math.atan2(Math.sin(h * RAD), Math.cos(h * RAD) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / RAD; if (h === -180) c.moveTo(s / 2 + az * k, ground - (a / RAD) * k * 2.5); else c.lineTo(s / 2 + az * k, ground - (a / RAD) * k * 2.5); }
        c.stroke();
      };
      const dec = Equator(Body.Sun, new Date(ms), HERE, true, true).dec * RAD;
      arc(23.44 * RAD, 'rgba(255,255,255,.35)', s * 0.006); arc(-23.44 * RAD, 'rgba(255,255,255,.35)', s * 0.006); arc(dec, '#ffe08a', s * 0.016);
      const y = ground - (90 - 52.1 + dec / RAD) * k * 2.5, g = c.createRadialGradient(s / 2, y, 0, s / 2, y, s * 0.09);
      g.addColorStop(0, '#fff'); g.addColorStop(0.45, '#ffe9a8'); g.addColorStop(1, 'rgba(255,220,120,0)');
      c.fillStyle = g; c.fillRect(s / 2 - s * 0.1, y - s * 0.1, s * 0.2, s * 0.2);
      c.fillStyle = '#16301f'; c.fillRect(0, ground, s, s);
      // the edge of the sun and the air count as well
      const hours = (2 * Math.acos(Math.max(-1, Math.min(1, (Math.sin(-0.833 * RAD) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec)))))) / RAD / 15, minutes = Math.round(hours * 60);
      words(`${Math.floor(minutes / 60)} u ${String(minutes % 60).padStart(2, '0')} licht`, s, s * 0.83);
    };
  }
  if (kind === 'apsis') return (ms, s) => {
    const r = s * 0.3, d = away(Body.Sun, ms) / 149_597_870.7;
    c.fillStyle = '#05060a'; c.fillRect(0, 0, s, s);
    ball({ name: 'Zon', lit: 1, right: true, tilt: 0 }, Math.round((r / d) * 4) / 4, s / 2, s / 2);
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = s * 0.006; c.setLineDash([s * 0.02, s * 0.02]);
    c.beginPath(); c.arc(s / 2, s / 2, r, 0, TURN); c.stroke(); c.setLineDash([]);
  };
  // shooting stars: all of them away from one point
  const streaks = Array.from({ length: 46 }, (_, i) => ({ a: (i * 2.39996) % TURN, from: 0.12 + ((i * 0.618) % 1) * 0.3, at: (i * 0.7548) % 1, pace: 0.9 + ((i * 0.33) % 1) * 0.7 }));
  const chance = (n: number) => { const x = Math.sin(n * 12.9898) * 43_758.5453; return x - Math.floor(x); }, dots = Array.from({ length: 34 }, (_, i) => [chance(i + 1), chance(i + 101), 0.3 + chance(i + 201) * 0.5] as const);
  return (ms, s, seconds) => {
    night(s);
    for (const [x, y, a] of dots) { c.fillStyle = `rgba(255,255,255,${a})`; c.beginPath(); c.arc(x * s, y * s, s * 0.005, 0, TURN); c.fill(); }
    const busy = 10 ** ((-(shower?.short ?? 0.3) * Math.abs(ms - peak)) / DAY), shown = Math.max(1, Math.round(busy * streaks.length));
    c.lineCap = 'round';
    for (const { a, from, at, pace } of streaks.slice(0, shown)) {
      const t = ((seconds * 0.22 * pace + at) % 1) * 5;
      if (t > 1) continue;
      const near = from + t * 0.34, tail = Math.max(from, near - 0.17), x = (r: number) => s * (0.5 + Math.cos(a) * r), y = (r: number) => s * (0.42 + Math.sin(a) * r), g = c.createLinearGradient(x(tail), y(tail), x(near), y(near)), bright = Math.sin(Math.PI * t);
      g.addColorStop(0, 'rgba(200,235,225,0)'); g.addColorStop(1, `rgba(255,255,255,${bright})`);
      c.strokeStyle = g; c.lineWidth = s * 0.011; c.beginPath(); c.moveTo(x(tail), y(tail)); c.lineTo(x(near), y(near)); c.stroke();
    }
  };
}

function away(body: Body, ms: number) { return Equator(body, new Date(ms), HERE, true, true).dist * 149_597_870.7; }
