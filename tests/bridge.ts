import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

/** An imitated Hue bridge that remembers its lamps, as far as the documentation describes it. */
export async function startBridge() {
  const b = {
    zones: [] as { name: string; lamps: string[]; kind?: string }[],
    /** What kind of room it is in the Hue app, by name. */
    kinds: {} as Record<string, string>,
    /** How lamps shine, by id. Without an entry a lamp can only dim. */
    looks: {} as Record<string, { brightness?: number; mirek?: number | null; xy?: { x: number; y: number }; /** For a strip that shows several colours. */ along?: { x: number; y: number }[] }>,
    /** Themes, with the lamp they are about, or the whole room when there is none. */
    scenes: [] as { id: string; name: string; group: string; now?: string; colors?: { x: number; y: number }[]; targets?: string[]; daily?: boolean }[],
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
        const scene = b.scenes.find((s) => req.url!.endsWith(`/${s.daily ? 'smart_scene' : 'scene'}/${s.id}`));
        if (scene) {
          b.writes.push({ path: req.url!, body: JSON.parse(body) });
          if (b.onSwitch === 'error') return send({ errors: [{ description: 'device has communication issues' }], data: [] }, 207);
          const { action } = (JSON.parse(body) as { recall: { action: string } }).recall;
          if (b.onSwitch !== 'ignore') { for (const s of b.scenes) if (s.group === scene.group) s.now = 'inactive'; scene.now = action === 'active' ? 'static' : action === 'activate' ? 'active' : action; }
          return b.onSwitch === 'lose answer' ? req.socket.destroy() : send({ errors: [], data: [{ rid: scene.id, rtype: 'scene' }] });
        }
        const { on, dimming, color_temperature: white, color } = JSON.parse(body) as { on: { on: boolean }; dimming?: { brightness: number }; color_temperature?: { mirek: number }; color?: { xy: { x: number; y: number } } }, id = decodeURIComponent(req.url!.split('/').at(-1)!), zone = b.zones.find((z) => id === `alles-${z.name}`);
        const aim = b.lamps.filter((l) => (req.url!.includes('/grouped_light/') ? zone?.lamps.includes(l.id) ?? id === `alles-${l.room}` : l.id === id));
        b.writes.push({ path: req.url!, body: JSON.parse(body) });
        if (b.onSwitch === 'error') return send({ errors: [{ description: 'device has communication issues' }], data: [] }, 207);
        if (b.onSwitch !== 'ignore') for (const l of aim) if (l.status === 'connected') {
          l.on = on.on;
          if (dimming || white || color) b.looks[l.id] = { ...b.looks[l.id], ...(dimming && { brightness: dimming.brightness }), ...(white && { mirek: white.mirek, along: [] }), ...(color && { xy: color.xy, mirek: null, along: [] }) };
        }
        return b.onSwitch === 'lose answer' ? req.socket.destroy() : send({ errors: [], data: [{ rid: id, rtype: 'light' }] });
      }
      const services = (name: string) => [{ rid: `alles-${name}`, rtype: 'grouped_light' }];
      if (req.url === '/clip/v2/resource/room') return send({ errors: [], data: [...new Set(b.lamps.map((l) => l.room))].filter(Boolean).map((name) => ({ id: `k-${name}`, metadata: { name, archetype: b.kinds[name!] ?? 'other' }, services: services(name), children: b.lamps.filter((l) => l.room === name).map((l) => ({ rid: `d-${l.id}`, rtype: 'device' })) })) });
      if (req.url === '/clip/v2/resource/zone') return send({ errors: [], data: b.zones.map((z) => ({ id: `z-${z.name}`, metadata: { name: z.name, archetype: z.kind ?? 'other' }, services: services(z.name), children: z.lamps.map((rid) => ({ rid, rtype: 'light' })) })) });
      if (req.url === '/clip/v2/resource/light') return send({ errors: [], data: b.lamps.map((l) => ({ id: l.id, owner: { rid: `d-${l.id}`, rtype: 'device' }, metadata: { name: l.name, archetype: l.archetype }, on: { on: l.on }, ...(l.archetype === 'plug' ? {} : { dimming: { brightness: b.looks[l.id]?.brightness ?? 80, min_dim_level: 2 } }),
        ...(b.looks[l.id]?.mirek !== undefined && { color_temperature: { mirek: b.looks[l.id]!.mirek, mirek_valid: b.looks[l.id]!.mirek != null, mirek_schema: { mirek_minimum: 153, mirek_maximum: 500 } } }),
        ...(b.looks[l.id]?.xy && { color: { xy: b.looks[l.id]!.xy, gamut_type: 'C', gamut: { red: { x: 0.6915, y: 0.3083 }, green: { x: 0.17, y: 0.7 }, blue: { x: 0.1532, y: 0.0475 } } } }),
        ...(b.looks[l.id]?.along && { gradient: { points: b.looks[l.id]!.along!.map((xy) => ({ color: { xy } })), mode: 'interpolated_palette', points_capable: 5 } }) })) });
      if (req.url === '/clip/v2/resource/scene') return send({ errors: [], data: b.scenes.filter((s) => !s.daily).map((s) => ({ id: s.id, metadata: { name: s.name }, group: { rid: s.group, rtype: 'room' }, status: { active: s.now ?? 'inactive' }, actions: (s.targets ?? []).map((rid) => ({ target: { rid, rtype: 'light' }, action: { on: { on: true }, color_temperature: { mirek: 366 } } })), palette: { color: (s.colors ?? []).map((xy) => ({ color: { xy }, dimming: { brightness: 80 } })), dimming: [], color_temperature: [] } })) });
      if (req.url === '/clip/v2/resource/smart_scene') return send({ errors: [], data: b.scenes.filter((s) => s.daily).map((s) => ({ id: s.id, metadata: { name: s.name }, group: { rid: s.group, rtype: 'room' }, state: s.now ?? 'inactive', week_timeslots: [{ timeslots: (s.targets ?? []).map((rid) => ({ target: { rid, rtype: 'scene' } })) }] })) });
      if (req.url === '/clip/v2/resource/zigbee_connectivity') return send({ errors: [], data: b.lamps.map((l) => ({ owner: { rid: `d-${l.id}`, rtype: 'device' }, status: l.status })) });
      send({}, 404);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  b.host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return b;
}
