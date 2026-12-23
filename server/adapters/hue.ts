import { z } from 'zod';
import { isDownstairs, isOutside } from '../../shared/lights.ts';
import type { Lamp, LampGroup, Report } from '../../shared/types.ts';
import { baseUrl, localJson } from './http.ts';
import type { Adapter } from './types.ts';

const reference = z.object({ rid: z.string(), rtype: z.string() });
const lights = z.object({ data: z.array(z.object({ id: z.string(), owner: reference, metadata: z.object({ name: z.string(), archetype: z.string().optional() }).optional(), on: z.object({ on: z.boolean() }), dimming: z.object({ brightness: z.number() }).optional() })) });
const rooms = z.object({ data: z.array(z.object({ id: z.string(), metadata: z.object({ name: z.string() }), children: z.array(reference) })) });
const radio = z.object({ data: z.array(z.object({ owner: z.object({ rid: z.string() }), status: z.string() })) });

/** Typical use of one lamp at full brightness and while "off". Hue does not report power. */
const LAMP = { full: 9, off: 0.5 };

/** Philips Hue bridge, local API v2. */
export function hue({ host, key, rooms: only, control }: { host: string; key: string; rooms?: string[]; control?: boolean }): Adapter {
  const get = (resource: string) => localJson(`${baseUrl(host, 'https')}/clip/v2/resource/${resource}`, { headers: { 'hue-application-key': key } });
  return {
    via: 'Philips Hue', everyMs: 10_000,
    async read() {
      const report = parseHue(await get('light'), await get('room'), only);
      if (control) {
        const { lamps, groups: found } = await readLighting(get), wanted = found.filter((g) => !only || (g.type === 'room' && only.includes(g.name)));
        report.lamps = only ? lamps.filter((l) => wanted.some((g) => g.lamps.includes(l.id))) : lamps;
        report.groups = wanted.map((g) => ({ ...g, together: undefined }));
      }
      return report;
    }
  };
}

export interface Lighting { lamps: Lamp[]; groups: (LampGroup & { /** The service that switches all of it at once. null when there is a plug in it. */ together: string | null })[] }

const groups = z.object({ data: z.array(z.object({ id: z.string(), metadata: z.object({ name: z.string(), archetype: z.string().optional() }), children: z.array(reference), services: z.array(reference).default([]) })) });
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'nl', { numeric: true });

/** Everything that can be switched: lamps by name, and the rooms and zones in the order of the bridge. */
export async function readLighting(get: (resource: string) => Promise<unknown>): Promise<Lighting> {
  // one after the other: a bridge refuses more than three questions at once
  const all = lights.parse(await get('light')).data, links = radio.parse(await get('zigbee_connectivity')).data;
  // anything can be behind a plug, a heater too, so WattF never switches one. Only plugs cannot be dimmed
  const plugs = new Set(all.filter((l) => l.metadata?.archetype === 'plug' || !l.dimming).map((l) => l.id));
  const lamps = all.filter((l) => !plugs.has(l.id)).map((l) => ({ id: l.id, name: l.metadata?.name ?? 'Lamp', on: l.on.on, reachable: (links.find((r) => r.owner.rid === l.owner.rid)?.status ?? 'connected') === 'connected' })).sort(byName);
  const read = async (type: LampGroup['type']) => groups.parse(await get(type)).data.map((g) => {
    // a room holds devices, a zone holds lamps
    const own = all.filter((l) => g.children.some((c) => c.rid === l.owner.rid || c.rid === l.id));
    const service = g.services.find((s) => s.rtype === 'grouped_light')?.rid ?? null;
    const { name, archetype } = g.metadata;
    return { id: g.id, name, type, ...(isOutside(name, archetype) && { outside: true }), ...(isDownstairs(name, archetype) && { downstairs: true }), lamps: lamps.filter((l) => own.some((o) => o.id === l.id)).map((l) => l.id), together: own.some((l) => plugs.has(l.id)) ? null : service };
  }).filter((g) => g.lamps.length);
  const rooms = await read('room');
  // a zone with exactly the lamps of a room would only show them twice
  const zones = (await read('zone')).filter((z) => !rooms.some((r) => r.lamps.join() === z.lamps.join()));
  return { lamps, groups: [...rooms, ...zones] };
}

export function parseHue(lightBody: unknown, roomBody: unknown, only?: string[]): Report {
  const lamps = lights.parse(lightBody).data;
  const watts = (l: (typeof lamps)[number]) => (l.on.on ? LAMP.off + ((LAMP.full - LAMP.off) * (l.dimming?.brightness ?? 100)) / 100 : LAMP.off);
  const list = rooms.parse(roomBody).data.filter((r) => !only || only.includes(r.metadata.name)).map((r) => {
    const own = lamps.filter((l) => r.children.some((c) => c.rid === l.owner.rid || c.rid === l.id)), lit = own.filter((l) => l.on.on);
    return { id: r.id, name: r.metadata.name, on: lit.length > 0, lamps: lit.length, watts: own.reduce((n, l) => n + watts(l), 0), since: null };
  });
  return {
    activity: lamps.some((l) => l.on.on) ? 'on' : 'off', rooms: list,
    power: { value: lamps.reduce((n, l) => n + watts(l), 0), quality: 'estimated' }
  };
}
