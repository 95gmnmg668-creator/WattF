import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import type { Sources } from '../server/engine.ts';
import { startMeter } from '../server/meter.ts';
import { OwnBox } from '../server/own.ts';
import { startFakeHome } from '../server/sim/devices.ts';
import { houseAt } from '../server/sim/house.ts';
import { Measuring } from '../shared/measure.ts';
import { HOUR, startOfDay } from '../shared/time.ts';
import type { State } from '../shared/types.ts';
import { market, weather } from './helpers.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-'));

/** An invented house, a reading every 5 seconds. `own`: what is on from and until which second, on the first phase. */
function* house(own: [number, number, number][], seconds: number, start = 0) {
  for (let s = 0; s <= seconds; s += 5) {
    const watts = [150 + 3 * Math.sin(s), 700 + s / 2 + 5 * Math.sin(s * 3), 60 + 2 * Math.sin(s * 2)];
    for (const [from, to, w] of own) if (s >= from && s < to) watts[0]! += w;
    yield { at: start + s * 1000, watts: watts.map(Math.round) };
  }
}
const measure = (own: [number, number, number][], seconds: number, since = 0) => { const m = new Measuring(); for (const r of house(own, seconds)) m.add(r.at, r.watts); return m.result(since * 1000); };

it('measures a small appliance, and is only sure once it is off again', () => {
  expect(measure([], 300)).toBeNull();
  const on = measure([[60, 999, 40]], 100), off = measure([[60, 120, 40]], 160);
  expect(on).toMatchObject({ sure: false, from: 60_000, to: null });
  expect(off).toMatchObject({ sure: true, from: 60_000, to: 120_000 });
  for (const m of [on, off]) expect(Math.abs(m!.watts - 40)).toBeLessThan(6);
});

it('is not sure when what went off is something else, or went on before', () => {
  expect(measure([[60, 999, 90], [120, 999, -45]], 200)).toMatchObject({ sure: false });
  expect(measure([[60, 120, 90]], 200, 100)).toBeNull();
});

it('starts over after a hole in the readings', () => {
  const m = new Measuring();
  for (const r of house([], 60)) m.add(r.at, r.watts);
  for (const r of house([[0, 999, 500]], 60, 600_000)) m.add(r.at, r.watts);
  expect(m.result(0)).toBeNull();
});

it('keeps the names, also those from before and after another name', () => {
  const dir = folder(), box = new OwnBox(dir, ['Waterkoker', 'waterkoker', '?']);
  expect(box.list).toEqual([{ id: 'eigen-waterkoker', name: 'Waterkoker', watts: null }]);
  expect(box.add(' ?')).toBeNull();
  expect(box.rename('eigen-waterkoker', 'Theepot')).toBe(true);
  // the id belongs to the first one, with its recordings
  expect(box.add('Waterkoker')!.id).toBe('eigen-waterkoker-2');
  expect(box.rename('eigen-waterkoker-2', 'theepot')).toBe(false);
  box.measured('eigen-waterkoker', 1999.6);
  expect(box.remove('eigen-waterkoker-2')).toBe(true);
  // the old names came along once, so what was taken away stays away
  expect(new OwnBox(dir, ['Waterkoker', 'Tosti']).list).toEqual([{ id: 'eigen-waterkoker', name: 'Theepot', watts: 2000 }]);
});

it('adds, measures, renames and takes away an appliance while it runs', async () => {
  const home = await startFakeHome(() => houseAt(20, { temperature: 7, sun: 0 })), dir = folder();
  const sources: Sources = {
    market: async (from, to) => ({ slots: market(from, (to - from) / HOUR, () => 0.15), used: ['test'], failed: [], checked: 0, differs: 0 }),
    weather: async () => weather(startOfDay(Date.now(), -14), 17 * 24, () => ({ isDay: false }))
  };
  const host = (home.config.devices.find((d) => d.id === 'p1')!.link as { host: string }).host, running = await startMeter(host, { dir, sources }), server = createApp(running, folder());
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as { port: number };
  const put = (body: object, path = 'appliance') => fetch(`http://127.0.0.1:${port}/api/${path}`, { method: 'PUT', body: JSON.stringify(body) });
  const find = (state: State, id: string) => state.devices.find((d) => d.id === id);
  try {
    running.engine.hub.stop();
    // the last answer that was still on its way
    await running.engine.hub.poll(true);
    const r = running.engine.recogniser!;
    let at = Date.now();
    const feed = (own: [number, number, number][], seconds: number) => { for (const x of house(own, seconds, at)) r.add(x.at, x.watts); at += seconds * 1000 + 5000; };
    feed([], 60);

    for (const wrong of [{ add: ' ' }, { add: 'x'.repeat(21) }, { add: 'Lamp', remove: 'dryer' }]) expect((await put(wrong)).status).toBe(400);
    for (const wrong of [{ add: 'Droger' }, { add: '?!' }, { remove: 'dryer' }, { device: 'dryer', name: 'Iets' }]) expect((await put(wrong)).status).toBe(409);

    const added = await (await put({ add: 'Aquarium' })).json() as State;
    expect(find(added, 'eigen-aquarium')).toMatchObject({ kind: 'other', name: 'Aquarium', own: { watts: null }, recognise: { recording: { stage: 'waiting', begun: null, watts: null, measuring: { ready: true, seen: null } } } });
    feed([[60, 999, 90]], 100);
    expect(find(running.engine.state(), 'eigen-aquarium')!.recognise!.recording).toMatchObject({ begun: null, watts: expect.closeTo(90, -1), measuring: { seen: { off: false } } });
    feed([[0, 30, 90]], 90);
    const small = find(running.engine.state(), 'eigen-aquarium')!;
    expect(small).toMatchObject({ own: { watts: expect.closeTo(90, -1) }, recognise: { recording: null, result: 'measured', recordings: 0 } });
    expect((await put({ device: 'eigen-aquarium', action: 'seen' }, 'learn')).status).toBe(200);
    expect(find(running.engine.state(), 'eigen-aquarium')!.recognise!.result).toBeNull();

    // a big one goes on, to recognise it later, also when something bigger comes on after a while
    expect((await put({ add: 'Frituurpan' })).status).toBe(200);
    expect((await put({ add: 'Lamp' })).status).toBe(200);
    expect(r.recording!.device).toBe('eigen-frituurpan');
    feed([[60, 9999, 1850], [900, 1100, 3000]], 1300);
    expect(r.status('eigen-frituurpan').recording).toMatchObject({ stage: 'enough', watts: expect.closeTo(1850, -2), measuring: {} });
    expect(r.stop('eigen-frituurpan')).toBe(true);
    const big = find(running.engine.state(), 'eigen-frituurpan')!;
    expect(big).toMatchObject({ recognise: { recordings: 1, result: 'learned' } });
    expect(Math.abs(big.own!.watts! - 1850)).toBeLessThan(40);

    const renamed = await (await put({ device: 'eigen-frituurpan', name: 'Airfryer 2' })).json() as State;
    expect(find(renamed, 'eigen-frituurpan')).toMatchObject({ name: 'Airfryer 2', recognise: { recordings: 1 } });
    expect((await put({ remove: 'eigen-frituurpan' })).status).toBe(200);
    expect(running.engine.state().devices.filter((d) => d.own).map((d) => d.name)).toEqual(['Aquarium', 'Lamp']);
    expect(readdirSync(join(dir, 'recognise'))).toEqual(['profiles.json']);
    expect(JSON.parse(readFileSync(join(dir, 'recognise', 'profiles.json'), 'utf8'))).toEqual({});

    // taking it away also ends its recording, and what is on too shortly is still measured
    r.start('eigen-lamp');
    expect((await put({ remove: 'eigen-lamp' })).status).toBe(200);
    expect(r.recording).toBeNull();
    r.start('eigen-aquarium');
    feed([[60, 120, 2000]], 200);
    expect(r.status('eigen-aquarium')).toMatchObject({ recording: null, result: 'measured' });
    expect(running.engine.own!.list[0]!.watts).toBeGreaterThan(1900);
  } finally { server.closeAllConnections(); server.close(); await running.stop(); await home.close(); }
}, 15_000);

it('leaves the recordings of an appliance with a longer id alone', async () => {
  const { Recogniser } = await import('../server/recogniser.ts'), dir = folder(), r = new Recogniser(dir, []);
  for (const id of ['eigen-pan', 'eigen-pan-2']) {
    r.knows(id);
    r.start(id);
    for (const x of house([[60, 700, 2000]], 900, id.length * 1e9)) r.add(x.at, x.watts);
    r.finish(id);
  }
  writeFileSync(join(dir, 'recognise', 'iets.txt'), '');
  r.drop('eigen-pan');
  expect(readdirSync(join(dir, 'recognise')).filter((f) => f.startsWith('eigen-'))).toEqual([expect.stringMatching(/^eigen-pan-2-\d+\.json$/)]);
});
