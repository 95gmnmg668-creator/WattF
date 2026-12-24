import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** An imitated Hue bridge that remembers its lamps, as far as the documentation describes it. */
export async function startBridge() {
  const b = {
    zones: [] as { name: string; lamps: string[]; kind?: string }[],
    /** What kind of room it is in the Hue app, by name. */
    kinds: {} as Record<string, string>,
    lamps: [{ id: 'a', name: 'Lamp B', on: true, status: 'connected', room: 'Woonkamer', archetype: 'sultan_bulb' }, { id: 'b', name: 'Lamp A', on: false, status: 'connected', room: 'Woonkamer', archetype: 'sultan_bulb' }, { id: 'c', name: 'Lamp C', on: true, status: 'connectivity_issue', room: 'Kamer A', archetype: 'sultan_bulb' }],
    /** How it answers a switch: do it, do it without an answer, accept it but do nothing, or report an error. */
    onSwitch: 'do' as 'do' | 'lose answer' | 'ignore' | 'error', model: 'BSB002', /** How long it thinks about a switch, in ms. */ slow: 0, pressed: true, writes: [] as { path: string; body: unknown }[], host: '', close() { server.closeAllConnections(); server.close(); }
  };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; }).on('end', () => {
      const send = (data: unknown, status = 200) => { setTimeout(() => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data)), req.method === 'PUT' ? b.slow : 0); };
      if (req.url === '/api/config') return send({ name: 'Voorbeeld', bridgeid: '001788FFFE000000', modelid: b.model });
      if (req.url === '/api') return send(b.pressed ? [{ success: { username: 'sleutel' } }] : [{ error: { type: 101, description: 'link button not pressed' } }]);
      if (req.headers['hue-application-key'] !== 'sleutel') return send({ errors: [{ description: 'unauthorized' }], data: [] }, 403);
      if (req.method === 'PUT') {
        const { on } = JSON.parse(body) as { on: { on: boolean } }, id = decodeURIComponent(req.url!.split('/').at(-1)!), zone = b.zones.find((z) => id === `alles-${z.name}`);
        const aim = b.lamps.filter((l) => (req.url!.includes('/grouped_light/') ? zone?.lamps.includes(l.id) ?? id === `alles-${l.room}` : l.id === id));
        b.writes.push({ path: req.url!, body: JSON.parse(body) });
        if (b.onSwitch === 'error') return send({ errors: [{ description: 'device has communication issues' }], data: [] }, 207);
        if (b.onSwitch !== 'ignore') for (const l of aim) if (l.status === 'connected') l.on = on.on;
        return b.onSwitch === 'lose answer' ? req.socket.destroy() : send({ errors: [], data: [{ rid: id, rtype: 'light' }] });
      }
      const services = (name: string) => [{ rid: `alles-${name}`, rtype: 'grouped_light' }];
      if (req.url === '/clip/v2/resource/room') return send({ errors: [], data: [...new Set(b.lamps.map((l) => l.room))].filter(Boolean).map((name) => ({ id: `k-${name}`, metadata: { name, archetype: b.kinds[name!] ?? 'other' }, services: services(name), children: b.lamps.filter((l) => l.room === name).map((l) => ({ rid: `d-${l.id}`, rtype: 'device' })) })) });
      if (req.url === '/clip/v2/resource/zone') return send({ errors: [], data: b.zones.map((z) => ({ id: `z-${z.name}`, metadata: { name: z.name, archetype: z.kind ?? 'other' }, services: services(z.name), children: z.lamps.map((rid) => ({ rid, rtype: 'light' })) })) });
      if (req.url === '/clip/v2/resource/light') return send({ errors: [], data: b.lamps.map((l) => ({ id: l.id, owner: { rid: `d-${l.id}`, rtype: 'device' }, metadata: { name: l.name, archetype: l.archetype }, on: { on: l.on }, ...(l.archetype === 'plug' ? {} : { dimming: { brightness: 80 } }) })) });
      if (req.url === '/clip/v2/resource/zigbee_connectivity') return send({ errors: [], data: b.lamps.map((l) => ({ owner: { rid: `d-${l.id}`, rtype: 'device' }, status: l.status })) });
      send({}, 404);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  b.host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return b;
}
