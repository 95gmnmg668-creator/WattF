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
import { glow, hexAt, pointOf, reach, wheelOf } from '../shared/light.ts';
import { isOutside, lampsInside, lampsOn, placed } from '../shared/lights.ts';
import { chosen } from '../shared/shortcuts.ts';
import type { Device, Lamp, LampGroup } from '../shared/types.ts';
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

describe('how lamps shine', () => {
  const bulbs = async () => {
    const b = await bridge();
    b.lamps[2]!.room = 'Woonkamer';
    b.looks = { a: { mirek: 366, xy: { x: 0.45, y: 0.41 } }, b: { mirek: 300 } };
    return b;
  };
  it('reads the colours along a strip, unless it shines white', async () => {
    const b = await bulbs(), along = [{ x: 0.2, y: 0.1 }, { x: 0.6, y: 0.3 }], read = async () => (await lampsOf(b.host).read()).lamps.find((l) => l.id === 'a')!.color;
    b.looks.a = { mirek: null, xy: along[0]!, along };
    expect((await read())!.along).toEqual(along);
    b.looks.a.along = [];
    expect((await read())!.along).toBeUndefined();
    b.looks.a = { mirek: 366, xy: along[0]!, along };
    expect((await read())!.along).toBeUndefined();
  });
  it('says for each lamp only what it can do', async () => {
    const b = await bulbs(), { lamps } = await lampsOf(b.host).read(), of = (id: string) => lamps.find((l) => l.id === id)!;
    expect(of('a')).toMatchObject({ brightness: 80, dimmest: 2, white: { mirek: 366, cold: 153, warm: 500 }, color: { point: { x: 0.45, y: 0.41 } } });
    expect(of('b').white).toBeDefined();
    expect(of('b').color).toBeUndefined();
    expect(of('c').white).toBeUndefined();
  });
  it.each([[{ brightness: 35 }, { dimming: { brightness: 35 } }], [{ mirek: 454 }, { color_temperature: { mirek: 454 } }], [{ color: pointOf('#ff1f1f') }, { color: { xy: pointOf('#ff1f1f') } }]])('asks once for %j', async (look, body) => {
    const b = await bulbs();
    expect(await lampsOf(b.host).look('a', look, 'person')).toMatchObject({ status: 'confirmed', action: 'set', look });
    expect(b.writes).toEqual([{ path: '/clip/v2/resource/light/a', body: { on: { on: true }, ...body } }]);
  });
  it('leaves lamps in a room off when others burn, and passes over lamps that cannot', async () => {
    const b = await bulbs();
    expect((await lampsOf(b.host).look('k-Woonkamer', { brightness: 20 }, 'person')).status).toBe('confirmed');
    expect(b.writes.map((w) => w.path)).toEqual(['/clip/v2/resource/light/a']);
    b.lamps[1]!.on = true;
    expect((await lampsOf(b.host).look('k-Woonkamer', { color: { x: 0.2, y: 0.2 } }, 'person')).status).toBe('confirmed');
    expect(b.writes.length).toBe(2);
    expect(await lampsOf(b.host).look('b', { color: { x: 0.2, y: 0.2 } }, 'person')).toMatchObject({ status: 'failed', reason: 'Deze lamp kan dat niet' });
    expect(b.writes.length).toBe(2);
  });
  it('is not confirmed when nothing changes', async () => {
    const b = await bulbs();
    b.onSwitch = 'ignore';
    expect((await lampsOf(b.host).look('a', { brightness: 10 }, 'person')).status).toBe('failed');
    expect(b.writes.length).toBe(1);
  });
  it('knows the closest colour that a lamp can make', () => {
    const gamut = [{ x: 0.7, y: 0.3 }, { x: 0.2, y: 0.7 }, { x: 0.15, y: 0.05 }];
    expect(reach({ x: 0.35, y: 0.35 }, gamut)).toEqual({ x: 0.35, y: 0.35 });
    expect(reach({ x: 0.9, y: 0.2 }, gamut)).toEqual({ x: 0.7, y: 0.3 });
    expect(reach({ x: 0.9, y: 0.2 })).toEqual({ x: 0.9, y: 0.2 });
  });
});

describe('themes of the Hue app', () => {
  const themed = async () => {
    const b = await bridge();
    b.scenes = [{ id: 'zon', name: 'Voorbeeldzon', group: 'k-Woonkamer', colors: [{ x: 0.6, y: 0.35 }, { x: 0.3, y: 0.15 }], targets: ['a', 'b'] }, { id: 'wit', name: 'Lezen', group: 'k-Woonkamer', now: 'static', targets: ['a'] }, { id: 'dag', name: 'Dagritme', group: 'k-Woonkamer', daily: true, targets: ['wit'] }];
    return b;
  };
  it('shows a theme, still or moving, and is confirmed once the bridge says that it is on', async () => {
    const b = await themed(), lamps = lampsOf(b.host);
    expect((await lamps.scene('zon', false, 'person')).status).toBe('confirmed');
    expect((await lamps.scene('zon', true, 'person')).status).toBe('confirmed');
    expect((await lamps.scene('dag', false, 'person')).status).toBe('confirmed');
    expect(b.writes).toEqual([{ path: '/clip/v2/resource/scene/zon', body: { recall: { action: 'active' } } }, { path: '/clip/v2/resource/scene/zon', body: { recall: { action: 'dynamic_palette' } } }, { path: '/clip/v2/resource/smart_scene/dag', body: { recall: { action: 'activate' } } }]);
  });
  it('sends once, and says so when nothing happens', async () => {
    const b = await themed();
    b.onSwitch = 'ignore';
    expect((await lampsOf(b.host).scene('zon', false, 'person')).status).toBe('failed');
    expect(b.writes.length).toBe(1);
  });
  it('leaves out a theme that also switches a plug, and a daily one that uses it', async () => {
    const b = await themed();
    b.lamps[1]!.archetype = 'plug';
    b.scenes[2]!.targets = ['zon'];
    const report = await hue({ host: b.host, key: 'sleutel', control: true }).read();
    expect(report.scenes!.map((s) => s.id)).toEqual(['wit']);
    expect((await lampsOf(b.host).scene('zon', false, 'person')).status).toBe('failed');
    expect(b.writes).toEqual([]);
  });
  it('puts the themes of a hidden zone with the room that has the same lamps', async () => {
    const b = await themed();
    b.zones = [{ name: 'Zelfde', lamps: ['a', 'b'] }];
    b.scenes = [{ id: 'zon', name: 'Voorbeeldzon', group: 'z-Zelfde', colors: [{ x: 0.6, y: 0.35 }, { x: 0.3, y: 0.15 }] }];
    expect((await hue({ host: b.host, key: 'sleutel', control: true }).read()).scenes).toMatchObject([{ group: 'k-Woonkamer', moves: true, active: false }]);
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
  it('changes the light of a lamp, and refuses what no lamp can be asked', async () => {
    const { b, tap, device } = await app(true);
    expect(await tap({ device: 'lights', lamp: 'a', look: { brightness: 40 } })).toBe(200);
    expect(device().report.lamps!.find((l) => l.id === 'a')!.brightness).toBe(40);
    for (const look of [{ brightness: 0 }, { brightness: 400 }, { mirek: 9 }, { color: { x: 2, y: 0 } }, {}]) expect(await tap({ device: 'lights', lamp: 'a', look })).toBe(400);
    expect(await tap({ device: 'lights', lamp: 'downstairs', look: { brightness: 40 } })).toBe(409);
    expect(b.writes.length).toBe(1);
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
    // upstairs is every other room in the house, and neither the garden nor downstairs takes part
    expect(await tap({ device: 'lights', lamp: 'upstairs', on: false })).toBe(200);
    expect(burning()).toEqual(['k1', 'h1', 't1']);
    expect(device().control!.last).toMatchObject({ part: 'upstairs', status: 'confirmed', by: 'person' });
    expect(await tap({ device: 'lights', lamp: 'upstairs', on: true })).toBe(200);
    expect(burning()).toEqual(['k1', 'h1', 't1', 's1']);
    // four switches in a row, and WattF may wait up to five seconds for the bridge at each of them
  }, 20_000);
  it('switches the attic and what is outside, once someone placed the rooms', async () => {
    const { b, tap, engine } = await app(true, (h) => {
      const lamp = (id: string, room: string) => ({ id, name: id, on: true, status: 'connected', room, archetype: 'sultan_bulb' });
      h.lamps = [lamp('k1', 'Keuken'), lamp('w1', 'Werkplek'), lamp('t1', 'Terras'), lamp('s1', 'Slaapkamer')];
      h.kinds = { Terras: 'terrace' };
    });
    const burning = () => b.lamps.filter((l) => l.on).map((l) => l.id), off = (lamp: string) => tap({ device: 'lights', lamp, on: false });
    expect(await off('attic')).toBe(409);
    engine.settings.update({ floors: { 'k-Keuken': 'downstairs', 'k-Werkplek': 'attic', 'k-Slaapkamer': 'upstairs' } });
    expect(await off('attic')).toBe(200);
    expect(burning()).toEqual(['k1', 't1', 's1']);
    expect(await off('outside')).toBe(200);
    expect(burning()).toEqual(['k1', 's1']);
  }, 20_000);
  it('knows the floors from the Hue app and an earlier choice, until someone places the rooms', () => {
    const room = (id: string, name: string, lamps: string[], more: Partial<LampGroup> = {}): LampGroup => ({ id, name, type: 'room', lamps, ...more });
    const rooms = [room('k', 'Keuken', ['1', '2']), room('t', 'Trap', ['3', '4']), room('b', 'Tuin', ['5'], { outside: true }), room('v', 'Zolderkamer', ['6'])], zone: LampGroup = { id: 'z', name: 'Beneden', type: 'zone', lamps: ['1', '2', '3', '5'], downstairs: true };
    const where = (groups: LampGroup[], floors = {}, picked: string[] | null = null) => Object.fromEntries(placed(groups, { floors, downstairs: picked }).filter((g) => g.type === 'room').map((g) => [g.id, g.floor]));
    expect(where([...rooms, zone])).toEqual({ k: 'downstairs', t: 'upstairs', b: 'outside', v: 'attic' });
    expect(where([...rooms, zone], {}, ['t', 'b'])).toEqual({ k: 'upstairs', t: 'downstairs', b: 'outside', v: 'attic' });
    // without a zone or a choice nobody knows, so nothing is made up
    expect(where(rooms)).toEqual({ k: undefined, t: undefined, b: 'outside', v: 'attic' });
    // another zone with that name, for a few lamps only, changes nothing
    expect(where([{ id: 'y', name: 'Beneden sfeer', type: 'zone', lamps: ['3', '4'], downstairs: true }, ...rooms, zone]).k).toBe('downstairs');
    // what someone placed wins, also from outside in the Hue app. A new room waits until someone places it
    expect(where([...rooms, zone], { k: 'attic', b: 'downstairs' }, ['k'])).toEqual({ k: 'attic', t: undefined, b: 'downstairs', v: 'attic' });
    const own = placed([...rooms, zone], { floors: { b: 'downstairs', k: 'outside' }, downstairs: null });
    expect([lampsOn(own, 'downstairs'), lampsOn(own, 'outside')]).toEqual([['5'], ['1', '2']]);
    // the lamp at the front door is in the hall, and in a zone outside
    const lamp = (id: string, on = true, reachable = true) => ({ id, name: id, on, reachable }) as Lamp;
    // also a room that nobody placed counts, the garden and a lamp without power do not
    expect(lampsInside({ groups: own, lamps: [lamp('1'), lamp('5'), lamp('99', false), lamp('6', true, false)] }).map((l) => l.id)).toEqual(['5', '99']);
    const door = placed([room('h', 'Hal', ['7', '8']), { id: 'o', name: 'Voordeur buiten', type: 'zone', lamps: ['8'], outside: true }], { floors: { h: 'downstairs' }, downstairs: null });
    expect([lampsOn(door, 'downstairs'), lampsOn(door, 'outside')]).toEqual([['7'], ['8']]);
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
  it('shows one for the summer in winter too while it is on, and keeps what cannot be reached', () => {
    const on = all.map((d) => (d.id === 'zolder' ? { ...d, report: { activity: 'on' as const } } : d));
    expect(ids(on, null)).toContain('zolder');
    expect(ids(on.map((d) => ({ ...d, availability: 'offline' as const, report: {} })), null)).toEqual(['downstairs', 'vaat', 'kamer']);
  });
  it('does not guess between air conditioners, and offers only what someone may operate', () => {
    expect(ids([all[0]!, device('gang', 'airco', 'Airco Gang')], null)).toEqual([]);
    expect(ids([all[0]!], null)).toEqual(['zolder']);
    expect(ids(all.map((d) => ({ ...d, control: undefined })), null)).toEqual([]);
  });
});

describe('the colours of a card', () => {
  const lamp = (more: Partial<Lamp>): Lamp => ({ id: 'a', name: 'Lamp', on: true, reachable: true, ...more });
  it('takes the colour of the light, dark enough for white words, and is plain when everything is off', () => {
    expect(glow([lamp({ on: false }), lamp({ reachable: false })])).toBeNull();
    expect(glow([lamp({ white: { mirek: 450, cold: 153, warm: 500 } })])!.color).toBe('#16181d');
    const blue = glow([lamp({ color: { point: pointOf('#2447ff') } }), lamp({ color: { point: pointOf('#ffd21a') } })])!;
    expect(blue.color).toBe('#fff');
    expect(blue.background).toContain('linear-gradient');
    expect(blue.background).not.toContain('#ffd');
  });
  it('shows every colour of a strip, and of a room no more than a few', () => {
    const point = pointOf('#2447ff'), along = ['#2447ff', '#ff1f8f', '#b01fff'].map(pointOf), count = (all: Lamp[]) => glow(all)!['--light'].match(/#/g)!.length;
    expect(count([lamp({ color: { point, along } })])).toBe(3);
    // one colour stays one colour
    expect(new Set(glow([lamp({ color: { point } })])!['--light'].match(/#\w+/g)).size).toBe(1);
    expect(count(Array.from({ length: 9 }, (_, i) => lamp({ color: { point: pointOf(hexAt(i * 40, 1)) } })))).toBe(6);
  });
  it('finds a colour back on the wheel', () => {
    for (const hue of [0, 45, 120, 200, 280, 340]) {
      const back = wheelOf(pointOf(hexAt(hue, 0.8)));
      expect(Math.abs(back.hue - hue)).toBeLessThan(3);
      expect(Math.abs(back.full - 0.8)).toBeLessThan(0.05);
    }
  });
});
