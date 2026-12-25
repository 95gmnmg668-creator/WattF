import { mkdtempSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { dayOf, followed, sunlight, tellPass, usable } from '../shared/station.ts';
import { createApp } from '../server/app.ts';
import type { Engine } from '../server/engine.ts';
import { readOrbit, StationKeeper } from '../server/sources/station.ts';

// the example of the documentation of CelesTrak, an orbit from 2020
const CSV = `OBJECT_NAME,OBJECT_ID,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY,EPHEMERIS_TYPE,CLASSIFICATION_TYPE,NORAD_CAT_ID,ELEMENT_SET_NO,REV_AT_EPOCH,BSTAR,MEAN_MOTION_DOT,MEAN_MOTION_DDOT
ISS (ZARYA),1998-067A,2020-07-12T21:16:01.000416,15.49507896,.0001413,51.6461,221.2784,89.1723,280.4612,0,U,25544,999,23600,-.31515E-4,-.2218E-4,0\r\n`;
const HOUR = 3_600_000, orbit = readOrbit(CSV), then = Date.parse(orbit.EPOCH + 'Z'), HERE = { lat: 52.1, lon: 5.2 };
afterEach(() => { vi.restoreAllMocks(); });

test('reads the orbit and refuses anything else', () => {
  expect(orbit.INCLINATION).toBe(51.6461);
  for (const wrong of ['', 'No GP data found', CSV.replace(',25544,', ',12345,'), CSV.replace('51.6461', 'abc')]) expect(() => readOrbit(wrong)).toThrow('CelesTrak');
});

test('the station goes around in an hour and a half, about 420 km up, and is in the shadow for part of it', () => {
  const way = followed(orbit), places = Array.from({ length: 93 }, (_, i) => way.at(then + i * 60_000)!);
  for (const p of places) { expect(p.high).toBeGreaterThan(400); expect(p.high).toBeLessThan(445); }
  const lit = places.filter((p) => p.lit > 0.5).length;
  expect(lit).toBeGreaterThan(50);
  expect(lit).toBeLessThan(93);
  const a = places[0]!.at, b = places[92]!.at;
  expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(900);
  expect(sunlight({ x: -6800, y: 0, z: 0 }, { x: 1, y: 0, z: 0 })).toBe(0);
  expect(sunlight({ x: -1000, y: 6750, z: 0 }, { x: 1, y: 0, z: 0 })).toBe(1);
});

test('a pass is high enough, sunlit and in the dark, from the west to the east', () => {
  const way = followed(orbit), passes = way.passes(HERE, then);
  expect(passes.length).toBeGreaterThan(2);
  for (const p of passes) {
    expect(p.top.altitude).toBeGreaterThanOrEqual(15);
    expect(p.end - p.start).toBeGreaterThanOrEqual(60_000);
    expect(p.end - p.start).toBeLessThan(8 * 60_000);
    for (const ms of [p.start, p.end]) { const s = way.from(HERE, ms)!; expect(s.altitude).toBeGreaterThan(10); expect(s.lit).toBeGreaterThan(0.5); }
    // it always moves to the east
    expect(Math.sin((p.to.azimuth * Math.PI) / 180)).toBeGreaterThan(Math.sin((p.from.azimuth * Math.PI) / 180));
  }
  // straight above the place that it flies over
  expect(way.passes(HERE, then + 20 * 24 * HOUR)).toEqual([]);
  expect(usable(orbit, then + 20 * 24 * HOUR)).toBe(false);
});

test('says when to go outside and where to look', () => {
  const evening = Date.parse('2027-01-08T17:33Z'), seen = (azimuth: number, altitude: number) => ({ azimuth, altitude });
  const pass = { start: evening, end: evening + 5 * 60_000, from: seen(270, 10), to: seen(95, 10), top: seen(180, 60), fades: false };
  expect(tellPass(pass, evening - 3 * HOUR)).toBe('Kijk vanavond om 18:33 naar het westen. Een felle stip die niet knippert is 5 minuten te zien, op zijn hoogst hoog in het zuiden, en verdwijnt in het oosten.');
  expect(tellPass(pass, evening + 60_000)).toContain('Hij komt nu over.');
  expect(dayOf(Date.parse('2027-01-09T04:00Z'), evening)).toBe('vannacht om 05:00');
  expect(dayOf(Date.parse('2027-01-09T06:00Z'), evening)).toBe('morgenochtend om 07:00');
  expect(dayOf(Date.parse('2027-01-11T17:00Z'), evening)).toBe('maandag om 18:00');
});

test('asks CelesTrak only now and then, keeps the answer, and waits after a mistake', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  let now = then, asked = 0, works = true;
  const load = () => { asked++; return works ? Promise.resolve(orbit) : Promise.reject(new Error('geen internet')); }, keeper = new StationKeeper(dir, load, () => now);
  expect(await Promise.all([keeper.current(), keeper.current()])).toEqual([orbit, orbit]);
  expect(asked).toBe(1);
  now += 7 * HOUR;
  await keeper.current();
  expect(asked).toBe(1);
  // after a restart it still knows
  const again = new StationKeeper(dir, load, () => now);
  expect(await again.current()).toEqual(orbit);
  expect(asked).toBe(1);
  works = false;
  now += 2 * HOUR;
  expect(await again.current()).toEqual(orbit);
  await again.current();
  expect(asked).toBe(2);
  now += 20 * 24 * HOUR;
  expect(await again.current()).toBeNull();
});

test('the screen gets the orbit with the town, and null when there is none', async () => {
  let known: typeof orbit | null = orbit;
  const server = createApp({ engine: { place: HERE } as Engine, access: null, station: { current: () => Promise.resolve(known) } as unknown as StationKeeper }, tmpdir());
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  const ask = async () => (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/station`)).json() as Promise<unknown>;
  expect(await ask()).toEqual({ orbit, place: HERE });
  known = null;
  expect(await ask()).toBeNull();
  server.close();
});
