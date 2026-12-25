/* global process, URL, console */
// Turns the path of Artemis II, as NASA publishes it (a CCSDS OEM file), into web/src/space/artemis.json.
// node scripts/artemis.mjs path/to/file.oem
import { readFileSync, writeFileSync } from 'node:fs';
import { GeoMoon, MakeTime } from 'astronomy-engine';

const LAUNCH = Date.parse('2026-04-01T22:35:00Z'), AU = 149_597_870.7, GAP = 3 * 3_600_000;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], size = (a) => Math.hypot(...a), unit = (a) => a.map((x) => x / size(a));
const moonAt = (t) => { const m = GeoMoon(MakeTime(new Date(t))); return [m.x * AU, m.y * AU, m.z * AU]; };
const all = readFileSync(process.argv[2], 'utf8').split(/\r?\n/).filter((l) => /^20\d\d-/.test(l)).map((l) => l.trim().split(/\s+/)).map(([t, ...v]) => ({ t: Date.parse(t.replace(/Z?$/, 'Z')), at: v.slice(0, 3).map(Number), speed: size(v.slice(3, 6).map(Number)) }));

// the moon is held still: along the line to it, along its own movement, and above that, in distances between the earth and the moon
const points = all.map(({ t, at, speed }) => {
  const m = moonAt(t), x = unit(m), z = unit(cross(m, moonAt(t + 60_000))), y = cross(z, x), far = size(m);
  return { t, v: [dot(at, x) / far, dot(at, y) / far, dot(at, z) / far], earth: size(at) - 6371, moon: size(at.map((a, i) => a - m[i])) - 1737.4, speed };
});
const gap = (p, a, b) => { const k = (p.t - a.t) / (b.t - a.t); return size(p.v.map((x, i) => x - a.v[i] - (b.v[i] - a.v[i]) * k)); };
const kept = [points[0]];
// only as many places as it takes to stay on the path; close to the earth and the moon that matters more
for (let i = 0; i < points.length - 1;) {
  let j = i + 1;
  while (j + 1 < points.length && points[j + 1].t - points[i].t < GAP && points.slice(i + 1, j + 1).every((p) => gap(p, points[i], points[j + 1]) < 0.012 * Math.min(size(p.v), size([p.v[0] - 1, p.v[1], p.v[2]])))) j++;
  kept.push(points[i = j]);
}
writeFileSync(new URL('../web/src/space/artemis.json', import.meta.url), JSON.stringify(kept.map((p) => [Math.round((p.t - LAUNCH) / 6000) / 10, ...p.v.map((x) => Math.round(x * 1e5) / 1e5), Math.round(p.earth), Math.round(p.moon), Math.round(p.speed * 1000) / 1000])).replaceAll('],[', '],\n[') + '\n');
console.log(kept.length, 'places');
