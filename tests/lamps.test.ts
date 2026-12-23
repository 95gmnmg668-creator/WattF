import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HueLamps } from '../server/control/hue.ts';
import { CommandLog } from '../server/control/log.ts';
import { checkBridge, tryLamp } from '../server/lamps.ts';

const open: Server[] = [];
afterEach(() => { for (const s of open.splice(0)) { s.closeAllConnections(); s.close(); } });

/** An imitated Hue bridge that remembers its lamps, as far as the documentation describes it. */
async function bridge() {
  const b = {
    lamps: [{ id: 'a', name: 'Lamp B', on: true, status: 'connected' }, { id: 'b', name: 'Lamp A', on: false, status: 'connected' }, { id: 'c', name: 'Lamp C', on: true, status: 'connectivity_issue' }],
    /** How it answers a switch: do it, do it without an answer, accept it but do nothing, or report an error. */
    onSwitch: 'do' as 'do' | 'lose answer' | 'ignore' | 'error', model: 'BSB002', pressed: true, writes: [] as { path: string; body: unknown }[], host: ''
  };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; }).on('end', () => {
      const send = (data: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data)); };
      if (req.url === '/api/config') return send({ name: 'Voorbeeld', bridgeid: '001788FFFE000000', modelid: b.model });
      if (req.url === '/api') return send(b.pressed ? [{ success: { username: 'sleutel' } }] : [{ error: { type: 101, description: 'link button not pressed' } }]);
      if (req.headers['hue-application-key'] !== 'sleutel') return send({ errors: [{ description: 'unauthorized' }], data: [] }, 403);
      if (req.method === 'PUT') {
        const { on } = JSON.parse(body) as { on: { on: boolean } }, lamp = b.lamps.find((l) => req.url === `/clip/v2/resource/light/${l.id}`)!;
        b.writes.push({ path: req.url!, body: JSON.parse(body) });
        if (b.onSwitch === 'error') return send({ errors: [{ description: 'device has communication issues' }], data: [] }, 207);
        if (b.onSwitch !== 'ignore') lamp.on = on.on;
        return b.onSwitch === 'lose answer' ? req.socket.destroy() : send({ errors: [], data: [{ rid: lamp.id, rtype: 'light' }] });
      }
      if (req.url === '/clip/v2/resource/light') return send({ errors: [], data: b.lamps.map((l) => ({ id: l.id, owner: { rid: `d-${l.id}`, rtype: 'device' }, metadata: { name: l.name }, on: { on: l.on } })) });
      if (req.url === '/clip/v2/resource/zigbee_connectivity') return send({ errors: [], data: b.lamps.map((l) => ({ owner: { rid: `d-${l.id}`, rtype: 'device' }, status: l.status })) });
      send({}, 404);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  open.push(server);
  b.host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return b;
}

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
    expect((await lampsOf(b.host).list()).map((l) => l.reachable)).toEqual([true, true, false]);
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
