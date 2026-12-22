import { z } from 'zod';
import type { Report } from '../../shared/types.ts';
import { baseUrl, localJson } from './http.ts';
import type { Adapter } from './types.ts';

const reference = z.object({ rid: z.string(), rtype: z.string() });
const lights = z.object({ data: z.array(z.object({ id: z.string(), owner: reference, on: z.object({ on: z.boolean() }), dimming: z.object({ brightness: z.number() }).optional() })) });
const rooms = z.object({ data: z.array(z.object({ id: z.string(), metadata: z.object({ name: z.string() }), children: z.array(reference) })) });

/** Typical use of one lamp at full brightness and while "off". Hue does not report power. */
const LAMP = { full: 9, off: 0.5 };

/** Philips Hue bridge, local API v2. */
export function hue({ host, key, rooms: only }: { host: string; key: string; rooms?: string[] }): Adapter {
  const get = (resource: string) => localJson(`${baseUrl(host, 'https')}/clip/v2/resource/${resource}`, { headers: { 'hue-application-key': key } });
  return {
    via: 'Philips Hue', everyMs: 10_000,
    async read() { return parseHue(await get('light'), await get('room'), only); }
  };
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
