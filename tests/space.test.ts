import { expect, test } from 'vitest';
import { heavensAt } from '../shared/heavens.ts';
import { SIGNS } from '../web/src/space/constellations.ts';
import { existsSync } from 'node:fs';
import { FAR } from '../web/src/space/far.ts';
import { risesAt } from '../web/src/space/overhead.ts';
import { Vector3 } from 'three';
import { CLOSEST, LAUNCH, liveAt, loopOf } from '../web/src/space/artemis.ts';
import { alone, beside } from '../web/src/space/berths.ts';
import { CRAFT } from '../web/src/space/craft.ts';
import { distancesAt } from '../web/src/space/space.ts';
import { voyagerAt } from '../web/src/space/voyager.ts';

test('distances follow the real sky', () => {
  // opposition of Mars on 19 February 2027, at 0.678 times the distance to the sun
  const at = distancesAt(Date.parse('2027-02-19T12:00Z'));
  expect(at.Mars / 1e6).toBeGreaterThan(100);
  expect(at.Mars / 1e6).toBeLessThan(103);
  expect(at.Earth / 1e6).toBeCloseTo(147.9, 0);
  expect(at.Moon).toBeGreaterThan(356_000);
  expect(at.Moon).toBeLessThan(407_000);
});

test('Voyager 1 was one light-day away on 18 November 2026, and does not come closer again', () => {
  const day = 299_792.458 * 86_400, at = (date: string) => voyagerAt('Voyager1', Date.parse(date)) / day;
  expect(at('2026-11-18T00:00Z')).toBeCloseTo(1, 2);
  for (const date of ['2026-12-24T00:00Z', '2027-06-15T00:00Z', '2028-06-15T00:00Z']) expect(at(date)).toBeGreaterThan(1);
  expect(at('2036-11-18T00:00Z')).toBeCloseTo(1.2, 1);
});

test('every spacecraft has a model, a portrait and the name of its maker', () => {
  for (const { model, note, away, at } of CRAFT) {
    for (const file of [`${model}.json`, `small/${model}.webp`]) expect(existsSync(`web/src/space/craft/${file}`)).toBe(true);
    expect(note).toContain('NASA');
    // outside its planet
    if (at) expect(away).toBeGreaterThan(1);
  }
});

test('every spacecraft stands clear of its planet and its air, and you look at it from outside', () => {
  const pole = new Vector3(0, 1, 0.3).normalize();
  for (const craft of CRAFT) {
    if (!craft.at) { const p = alone(new Vector3(20, 40, -60), new Vector3(3, 0, 8)); expect(p.look.length()).toBeCloseTo(1); continue; }
    const home = craft.at === 'Sun' ? new Vector3() : new Vector3(7, 0.2, -5), { at, look, stands } = beside({ home, size: 0.5, pole, rings: craft.at === 'Saturn' }, craft);
    expect(at.distanceTo(home) / 0.5).toBeGreaterThan(1.1);
    expect(look.length()).toBeCloseTo(1);
    expect(stands.length()).toBeCloseTo(1);
  }
});

test('what is not above the horizon says when it comes up', () => {
  const at = Date.parse('2026-12-27T22:00Z'), rises = risesAt(at);
  // everything that the picture on the Nu screen can be about has to be there
  for (const id of ['Moon', 'Jupiter', 'Mars', 'orion', 'andromeda']) expect(rises).not.toHaveProperty(id);
  // the sun comes up at a quarter to nine
  expect(Math.abs(rises.Sun! - Date.parse('2026-12-28T07:46Z'))).toBeLessThan(10 * 60_000);
  for (const t of Object.values(rises)) expect(t === null || (t > at && t < at + 86_400_000)).toBe(true);
  expect(risesAt(Date.parse('2027-06-21T11:00Z'))).not.toHaveProperty('Sun');
});

test('everything far away has its picture and stands inside it', () => {
  for (const { id, aim: [ra, dec], layers, wide } of FAR) for (const { map, corners } of layers) {
    for (const name of [map, `small/${id}`]) expect(existsSync(`web/src/space/far/${name}.webp`)).toBe(true);
    const [r, d] = [0, 1].map((i) => corners.map((c) => c[i]!)) as [number[], number[]];
    expect(ra).toBeGreaterThan(Math.min(...r)); expect(ra).toBeLessThan(Math.max(...r));
    expect(dec).toBeGreaterThan(Math.min(...d)); expect(dec).toBeLessThan(Math.max(...d));
    expect(wide).toBeGreaterThan(0);
  }
});

test('only a full moon is seen as standing in line with the sun', () => {
  expect(heavensAt(Date.parse('2026-12-23T22:30Z'))?.full).toBe(true);
  expect(heavensAt(Date.parse('2026-12-27T22:00Z'))?.full).toBeUndefined();
});

test('every constellation has lines between real places in the sky', () => {
  for (const { lines } of SIGNS) {
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) { expect(line.length).toBeGreaterThan(1); for (const [ra, dec] of line) { expect(ra).toBeGreaterThanOrEqual(0); expect(ra).toBeLessThanOrEqual(360); expect(Math.abs(dec!)).toBeLessThanOrEqual(90); } }
  }
});

test('Artemis II flies as NASA told: how far, when and around the moon', () => {
  const loop = loopOf(new Vector3(7, 0.2, -5), { earth: 0.38, moon: 0.104 }, (v) => new Vector3(v.x, v.z, -v.y)), lives = Array.from({ length: 2000 }, (_, i) => liveAt((i / 1999) * loop.last));
  // the official record, in kilometres
  expect(Math.abs(Math.max(...lives.map((l) => l.earth)) - 406_772)).toBeLessThan(50);
  expect(Math.min(...lives.map((l) => l.moon))).toBeGreaterThan(6_400);
  expect(Math.min(...lives.map((l) => l.moon))).toBeLessThan(6_700);
  expect(new Date(LAUNCH + CLOSEST * 60_000).toISOString().slice(0, 13)).toBe('2026-04-06T23');
  expect([lives[0]!.day, lives.at(-1)!.day]).toEqual([1, 10]);
  // it stays outside both, passes behind the moon, and time only goes forward
  const places = Array.from({ length: 2000 }, (_, i) => loop.when(i / 1999)), earth = new Vector3(7, 0.2, -5), away = loop.moon.clone().sub(earth).normalize();
  for (const [n, i] of places.entries()) {
    const at = loop.place(i);
    expect(at.distanceTo(earth)).toBeGreaterThan(0.38);
    expect(at.distanceTo(loop.moon)).toBeGreaterThan(0.104 * 1.5);
    if (n) expect(i).toBeGreaterThanOrEqual(places[n - 1]!);
  }
  expect(places.some((i) => loop.place(i).sub(loop.moon).dot(away) > 0.1)).toBe(true);
});
