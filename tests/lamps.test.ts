import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { hue } from '../server/adapters/hue.ts';
import { createApp } from '../server/app.ts';
import { parseConfig } from '../server/config.ts';
import { HueLamps } from '../server/control/hue.ts';
import { CommandLog } from '../server/control/log.ts';
import { checkBridge, tryLamp } from '../server/lamps.ts';
import { startWattf } from '../server/setup.ts';
import { downstairs, isOutside } from '../shared/lights.ts';
import { chosen } from '../shared/shortcuts.ts';
import type { Device, LampGroup } from '../shared/types.ts';
import { startBridge } from './bridge.ts';

const open: { close(): void }[] = [];
afterEach(() => { for (const s of open.splice(0)) s.close(); });
const bridge = async () => { const b = await startBridge(); open.push(b); return b; };

const lampsOf = (host: string, key = 'sleutel') => new HueLamps({ host, key, log: new CommandLog(null), wait: async () => undefined });

describe('switching a lamp', () => {
  it('changes only that lamp, and is confirmed once the bridge reports it', async () => {
    const b = await bridge();
    expect(await lampsOf(b.host).set('a', false, 'person')).toMatchObject({ status: 'confirmed', action: 'off', part: 'a', by: 'person' });
    expect(b.writes).toEqual([{ path: '/clip/v2/resource/light/a', body: { on: { on: false } } }]);
    expect(b.lamps.map((l) => l.on)).toEqual([false, false, true]);
  });
  it('reads without changing anything', async () => {
    const b = await bridge();
    expect((await lampsOf(b.host).read()).lamps.map((l) => l.reachable)).toEqual([true, true, false]);
    expect(b.writes).toEqual([]);
  });
  it.each([['c', 'niet bereiken'], ['weg', 'bestaat niet']])('sends nothing to lamp %s', async (id, reason) => {
    const b = await bridge(), command = await lampsOf(b.host).set(id, false, 'person');
    expect(command.status).toBe('failed');
    expect(command.reason).toContain(reason);
    expect(b.writes).toEqual([]);
  });
  it('never sends twice', async () => {
    const lost = await bridge();
    lost.onSwitch = 'lose answer';
    expect((await lampsOf(lost.host).set('a', false, 'person')).status).toBe('confirmed');
    const ignored = await bridge();
    ignored.onSwitch = 'ignore';
    expect((await lampsOf(ignored.host).set('a', false, 'person')).status).toBe('failed');
    expect([lost.writes.length, ignored.writes.length]).toEqual([1, 1]);
  });
  it('passes on what the bridge says went wrong', async () => {
    const b = await bridge();
    b.onSwitch = 'error';
    expect((await lampsOf(b.host).set('a', false, 'person')).reason).toContain('communication issues');
  });
  it('sends nothing with an old key', async () => {
    const b = await bridge();
    expect((await lampsOf(b.host, 'oud').set('a', false, 'person')).status).toBe('failed');
    expect(b.writes).toEqual([]);
  });
});

describe('the try-out', () => {
  const talk = (...replies: string[]) => { const said: string[] = []; return { said, ask: async () => replies.shift() ?? '', say: (line: string) => { said.push(line); } }; };
  const folder = () => mkdtempSync(join(tmpdir(), 'wattf-'));

  it('switches the chosen lamp and puts it back', async () => {
    const b = await bridge(), dir = folder(), t = talk(b.host, '2', 'ja', 'ja');
    expect(await tryLamp(dir, t)).toBe(true);
    // the list is in alphabetical order, so number 2 is lamp B
    expect(b.writes).toEqual([{ path: '/clip/v2/resource/light/a', body: { on: { on: false } } }, { path: '/clip/v2/resource/light/a', body: { on: { on: true } } }]);
    expect(t.said.join('\n')).toContain('Lamp C: geen verbinding');
    expect(statSync(join(dir, 'bridge.json')).mode & 0o077).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, 'commands.json'), 'utf8'))).toHaveLength(2);
    // a second time it already knows the bridge
    expect(await tryLamp(dir, talk('2', 'ja', 'ja'))).toBe(true);
  });
  it('takes a name too, and asks again when it does not know the answer', async () => {
    const b = await bridge(), t = talk(b.host, 'keuken', '7', 'lamp b', 'ja', 'ja');
    expect(await tryLamp(folder(), t)).toBe(true);
    expect(b.writes.map((w) => w.path)).toEqual(Array(2).fill('/clip/v2/resource/light/a'));
    expect(t.said.filter((l) => l.includes('Typ het nummer'))).toHaveLength(2);
  });
  it('does not guess between two lamps with the same name', async () => {
    const b = await bridge();
    b.lamps[1]!.name = 'Lamp B';
    expect(await tryLamp(folder(), talk(b.host, 'Lamp B', ''))).toBe(false);
    expect(b.writes).toEqual([]);
  });
  it.each([['no lamp', ['']], ['a number that does not exist', ['9', '']], ['no yes', ['1', '']]])('changes nothing after %s', async (_name, replies) => {
    const b = await bridge();
    expect(await tryLamp(folder(), talk(b.host, ...replies))).toBe(false);
    expect(b.writes).toEqual([]);
  });
  it('does not even ask for a key at another device or outside the home', async () => {
    const b = await bridge();
    b.model = 'iets anders';
    let paired = false;
    await expect(tryLamp(folder(), talk(b.host), async () => { paired = true; return ''; })).rejects.toThrow('geen Hue Bridge');
    await expect(checkBridge('8.8.8.8')).rejects.toThrow('eigen netwerk');
    expect(paired).toBe(false);
  });
});

describe('on the screen', () => {
  const PHONE = '192.168.1.20', nothing = { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => [] };
  async function app(control?: boolean, furnish: (b: Awaited<ReturnType<typeof bridge>>) => void = () => {}) {
    const b = await bridge(), only = parseConfig({ devices: [{ id: 'lights', kind: 'lights', name: 'Verlichting', link: { type: 'hue', host: b.host, key: 'sleutel', control } }] });
    furnish(b);
    const running = await startWattf({ dir: mkdtempSync(join(tmpdir(), 'wattf-')), only, sources: nothing, awake: () => false });
    open.push({ close: () => void running.stop() });
    await running.engine.hub.poll(true);
    const entered = running.access!.enter(running.access!.code), cookie = `wattf=${(entered as { key: string }).key}`;
    /** One tap, as it would come from another device. */
    const tap = (body: unknown, headers: Record<string, string> = { cookie }) => new Promise<number>((done) => {
      const req = Object.assign(Readable.from([JSON.stringify(body)]), { method: 'PUT', url: '/api/lamp', headers: { host: '192.168.1.5:4780', ...headers }, socket: { remoteAddress: PHONE } });
      const res = { headersSent: false, setHeader() { return res; }, writeHead(status: number) { done(status); return res; }, end() { return res; } };
      createApp(running, '/').emit('request', req, res);
    });
    return { b, tap, cookie, engine: running.engine, device: () => running.engine.state().devices[0]! };
  }

  it('switches the lamp that someone taps and shows what the bridge then reports', async () => {
    const { b, tap, device } = await app(true);
    expect(device().report.lamps!.map((l) => [l.name, l.on, l.reachable])).toEqual([['Lamp A', false, true], ['Lamp B', true, true], ['Lamp C', true, false]]);
    expect(await tap({ device: 'lights', lamp: 'b', on: true })).toBe(200);
    expect(b.writes).toEqual([{ path: '/clip/v2/resource/light/b', body: { on: { on: true } } }]);
    expect(device().report.lamps![0]!.on).toBe(true);
    expect(device().control!.last).toMatchObject({ status: 'confirmed', by: 'person' });
  });
  it('refuses a device without the code, another website and a lamp that is not on the screen', async () => {
    const { b, tap, cookie } = await app(true), wish = { device: 'lights', lamp: 'b', on: true };
    expect(await tap(wish, {})).toBe(401);
    expect(await tap(wish, { cookie, origin: 'http://ergens.anders' })).toBe(403);
    expect(await tap({ ...wish, lamp: '../room/x' })).toBe(409);
    expect(await tap({ ...wish, on: 'ja' })).toBe(400);
    expect(b.writes).toEqual([]);
  });
  it('only looks unless someone turned it on', async () => {
    const { b, tap, device } = await app();
    expect(device().report.lamps).toBeUndefined();
    expect(device().control).toBeUndefined();
    expect(await tap({ device: 'lights', lamp: 'b', on: true })).toBe(404);
    expect(b.writes).toEqual([]);
  });
  it('shows the zones and rooms of the bridge and switches one as a whole', async () => {
    const b = await bridge();
    // the second zone holds the same lamps as a room, so it is left out
    b.zones = [{ name: 'Beneden', lamps: ['a', 'c'] }, { name: 'Zithoek', lamps: ['b', 'a'] }];
    const adapter = hue({ host: b.host, key: 'sleutel', control: true });
    expect((await adapter.read()).groups).toEqual([
      { id: 'k-Woonkamer', name: 'Woonkamer', type: 'room', lamps: ['b', 'a'] }, { id: 'k-Kamer A', name: 'Kamer A', type: 'room', lamps: ['c'] }, { id: 'z-Beneden', name: 'Beneden', type: 'zone', lamps: ['a', 'c'], downstairs: true }
    ]);
    // lamp C has no connection, so it does not count
    expect((await lampsOf(b.host).set('z-Beneden', false, 'person')).status).toBe('confirmed');
    expect((await lampsOf(b.host).set('k-Woonkamer', true, 'person')).status).toBe('confirmed');
    expect(b.writes.map((w) => w.path)).toEqual(['/clip/v2/resource/grouped_light/alles-Beneden', '/clip/v2/resource/grouped_light/alles-Woonkamer']);
    expect(b.lamps.map((l) => l.on)).toEqual([true, true, true]);
    expect((await lampsOf(b.host).set('k-Kamer A', false, 'person')).status).toBe('failed');
    expect(b.writes).toHaveLength(2);
  });
  it('leaves a plug in a zone alone and switches the lamps around it one by one', async () => {
    const b = await bridge();
    b.lamps.push({ id: 'p', name: 'Stekker', on: true, status: 'connected', room: 'Woonkamer', archetype: 'plug' });
    b.lamps[1]!.on = true;
    expect((await lampsOf(b.host).set('k-Woonkamer', false, 'person')).status).toBe('confirmed');
    expect(b.writes.map((w) => w.path).sort()).toEqual(['/clip/v2/resource/light/a', '/clip/v2/resource/light/b']);
    expect(b.lamps.at(-1)!.on).toBe(true);
  });
  it('turns off everything downstairs except what is outside, and brings back exactly those lamps', async () => {
    const { b, tap, device, engine } = await app(true, (h) => {
      const lamp = (id: string, room: string, on: boolean) => ({ id, name: id, on, status: 'connected', room, archetype: 'sultan_bulb' });
      h.lamps = [lamp('k1', 'Keuken', true), lamp('k2', 'Keuken', false), lamp('h1', 'Hal', true), lamp('t1', 'Terras', true), lamp('s1', 'Slaapkamer', true)];
      h.kinds = { Terras: 'terrace' };
    });
    const burning = () => b.lamps.filter((l) => l.on).map((l) => l.id), below = (on: boolean) => tap({ device: 'lights', lamp: 'downstairs', on });
    // nobody picked the rooms yet
    expect(await below(false)).toBe(409);
    // the room outside does not count, not even when it is on the list
    engine.settings.update({ downstairs: ['k-Keuken', 'k-Hal', 'k-Terras'] });
    expect(await below(false)).toBe(200);
    expect(burning()).toEqual(['t1', 's1']);
    expect(b.writes.map((w) => w.path)).toEqual(['/clip/v2/resource/light/h1', '/clip/v2/resource/light/k1']);
    expect(device().control!.last).toMatchObject({ part: 'downstairs', status: 'confirmed', by: 'person' });
    // once more changes nothing and forgets nothing
    expect(await below(false)).toBe(200);
    expect(await below(true)).toBe(200);
    expect(burning()).toEqual(['k1', 'h1', 't1', 's1']);
  });
  it('knows what is downstairs from a zone in the Hue app, until someone picks it', () => {
    const groups: LampGroup[] = [{ id: 'k', name: 'Keuken', type: 'room', lamps: ['1', '2'] }, { id: 't', name: 'Trap', type: 'room', lamps: ['3', '4'] }, { id: 'b', name: 'Tuin', type: 'room', lamps: ['5'], outside: true }, { id: 'z', name: 'Beneden', type: 'zone', lamps: ['1', '2', '3', '5'], downstairs: true }];
    expect(downstairs(groups, null)).toEqual(['k']);
    expect(downstairs(groups, ['t', 'b'])).toEqual(['t']);
    // another zone with that name, for a few lamps only, changes nothing
    expect(downstairs([{ id: 'y', name: 'Beneden sfeer', type: 'zone', lamps: ['3', '4'], downstairs: true }, ...groups], null)).toEqual(['k']);
    expect(downstairs(groups.slice(0, 3), null)).toBeNull();
    expect(isOutside('Achtertuin')).toBe(true);
    expect(isOutside('Keuken', 'kitchen')).toBe(false);
  });
  it('does not offer a plug, because anything can be behind it', async () => {
    const b = await bridge();
    b.lamps[0]!.archetype = 'plug';
    const adapter = hue({ host: b.host, key: 'sleutel', control: true });
    expect((await adapter.read()).lamps!.map((l) => l.id)).toEqual(['b', 'c']);
    expect((await lampsOf(b.host).set('a', false, 'person')).status).toBe('failed');
    expect(b.writes).toEqual([]);
  });
  it('handles two taps one after the other', async () => {
    const { b, tap } = await app(true);
    expect(await Promise.all([tap({ device: 'lights', lamp: 'a', on: false }), tap({ device: 'lights', lamp: 'b', on: true })])).toEqual([200, 200]);
    expect(b.lamps.slice(0, 2).map((l) => l.on)).toEqual([false, true]);
  });
});

describe('the round buttons', () => {
  const device = (id: string, kind: Device['kind'], name: string, more: Partial<Device> = {}): Device => ({ id, kind, name, via: '', availability: 'live', simulated: false, seen: 1, problem: null, report: {}, control: { last: null }, ...more });
  const group = (id: string): LampGroup => ({ id, name: id, type: 'room', lamps: [id] });
  const all = [device('zolder', 'airco', 'Airco Zolder'), device('kamer', 'airco', 'Airco Woonkamer'), device('vaat', 'dishwasher', 'Vaatwasser', { control: { last: null, start: true } }), device('licht', 'lights', 'Verlichting', { report: { lamps: [], groups: [group('a'), group('b')] } })];
  const winter = Date.parse('2026-12-23T12:00:00Z'), july = Date.parse('2027-07-01T12:00:00Z');
  const ids = (devices: Device[], shortcuts: string[] | null, now = winter, summerShortcuts: string[] = []) => chosen(devices, { shortcuts, summerShortcuts }, now).map((s) => s.id);
  it('starts with what is downstairs, and shows no more than four', () => {
    expect(ids(all, null)).toEqual(['downstairs', 'vaat', 'kamer']);
    expect(ids(all, ['zolder', 'vaat'])).toEqual(['vaat', 'zolder']);
    expect(ids(all, ['downstairs', 'vaat', 'zolder', 'kamer'])).toHaveLength(4);
    expect(ids([...all, device('gang', 'airco', 'Airco Gang')], ['downstairs', 'vaat', 'zolder', 'kamer', 'gang'])).toHaveLength(4);
    expect(ids(all, [])).toEqual([]);
  });
  it('shows an air conditioner upstairs only in summer, unless someone chose otherwise', () => {
    expect(ids(all, null, july)).toEqual(['downstairs', 'vaat', 'zolder', 'kamer']);
    expect(ids(all, ['vaat', 'kamer'], july, ['kamer'])).toEqual(['vaat', 'kamer']);
    expect(ids(all, ['vaat', 'kamer'], winter, ['kamer'])).toEqual(['vaat']);
    expect(ids(all, ['zolder'], winter)).toEqual(['zolder']);
  });
  it('does not guess between air conditioners, and offers only what someone may operate', () => {
    expect(ids([all[0]!, device('gang', 'airco', 'Airco Gang')], null)).toEqual([]);
    expect(ids([all[0]!], null)).toEqual(['zolder']);
    expect(ids(all.map((d) => ({ ...d, control: undefined })), null)).toEqual([]);
  });
});
