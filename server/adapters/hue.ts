import { z } from 'zod';
import { hexOf, whiteHex } from '../../shared/light.ts';
import { isDownstairs, isOutside } from '../../shared/lights.ts';
import type { Lamp, LampGroup, LampScene, Report } from '../../shared/types.ts';
import { baseUrl, localJson } from './http.ts';
import type { Adapter } from './types.ts';

const reference = z.object({ rid: z.string(), rtype: z.string() });
const point = z.object({ x: z.number(), y: z.number() });
const lights = z.object({ data: z.array(z.object({ id: z.string(), owner: reference, metadata: z.object({ name: z.string(), archetype: z.string().optional() }).optional(), on: z.object({ on: z.boolean() }), dimming: z.object({ brightness: z.number(), min_dim_level: z.number().optional() }).optional(),
  color_temperature: z.object({ mirek: z.number().nullish(), mirek_valid: z.boolean().optional(), mirek_schema: z.object({ mirek_minimum: z.number(), mirek_maximum: z.number() }).optional() }).optional(),
  color: z.object({ xy: point, gamut: z.object({ red: point, green: point, blue: point }).optional() }).optional(),
  gradient: z.object({ points: z.array(z.object({ color: z.object({ xy: point }) })) }).nullish().catch(undefined)
})) });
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
        const lighting = await readLighting(get), { lamps, groups: found } = lighting, wanted = found.filter((g) => !only || (g.type === 'room' && only.includes(g.name)));
        report.lamps = only ? lamps.filter((l) => wanted.some((g) => g.lamps.includes(l.id))) : lamps;
        // without themes the lamps can still be switched
        const scenes = await readScenes(get, lighting).catch(() => []);
        report.scenes = scenes.filter((s) => wanted.some((g) => g.id === s.group));
        report.groups = wanted.map((g) => ({ ...g, together: undefined }));
      }
      return report;
    }
  };
}

export interface Lighting { lamps: Lamp[]; groups: (LampGroup & { /** The service that switches all of it at once. null when there is a plug in it. */ together: string | null })[]; /** Ids of what is never switched. */ plugs: Set<string>; /** Rooms with the same lamps as a zone that is left out, by the id of that zone. */ same: Map<string, string> }

const groups = z.object({ data: z.array(z.object({ id: z.string(), metadata: z.object({ name: z.string(), archetype: z.string().optional() }), children: z.array(reference), services: z.array(reference).default([]) })) });
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'nl', { numeric: true });

/** What this lamp can do besides on and off, and how it shines now. */
function looks({ dimming, color_temperature: white, color, gradient }: z.infer<typeof lights>['data'][number]): Partial<Lamp> {
  // some lamps of other makes report 0 and 65535 as their limits
  const points = white?.mirek != null && white.mirek_valid !== false ? [] : gradient?.points.map((p) => p.color.xy) ?? [];
  const { mirek_minimum: cold, mirek_maximum: warm } = white?.mirek_schema ?? { mirek_minimum: 0, mirek_maximum: 0 };
  return {
    ...(dimming && { brightness: dimming.brightness, ...(dimming.min_dim_level != null && { dimmest: dimming.min_dim_level }) }),
    ...(white && { white: { mirek: white.mirek_valid === false ? null : white.mirek ?? null, cold: cold || 153, warm: warm && warm < 65_535 ? warm : 500 } }),
    ...(color && { color: { point: color.xy, ...(color.gamut && { gamut: [color.gamut.red, color.gamut.green, color.gamut.blue] }), ...(points.length > 1 && { along: points }) } })
  };
}

/** Everything that can be switched: lamps by name, and the rooms and zones in the order of the bridge. */
export async function readLighting(get: (resource: string) => Promise<unknown>): Promise<Lighting> {
  // one after the other: a bridge refuses more than three questions at once
  const all = lights.parse(await get('light')).data, links = radio.parse(await get('zigbee_connectivity')).data;
  // anything can be behind a plug, a heater too, so WattF never switches one. Only plugs cannot be dimmed
  const plugs = new Set(all.filter((l) => l.metadata?.archetype === 'plug' || !l.dimming).map((l) => l.id));
  const lamps = all.filter((l) => !plugs.has(l.id)).map((l) => ({ id: l.id, name: l.metadata?.name ?? 'Lamp', on: l.on.on, reachable: (links.find((r) => r.owner.rid === l.owner.rid)?.status ?? 'connected') === 'connected', ...looks(l) })).sort(byName);
  const read = async (type: LampGroup['type']) => groups.parse(await get(type)).data.map((g) => {
    // a room holds devices, a zone holds lamps
    const own = all.filter((l) => g.children.some((c) => c.rid === l.owner.rid || c.rid === l.id));
    const service = g.services.find((s) => s.rtype === 'grouped_light')?.rid ?? null;
    const { name, archetype } = g.metadata;
    return { id: g.id, name, type, ...(isOutside(name, archetype) && { outside: true }), ...(isDownstairs(name, archetype) && { downstairs: true }), lamps: lamps.filter((l) => own.some((o) => o.id === l.id)).map((l) => l.id), together: own.some((l) => plugs.has(l.id)) ? null : service };
  }).filter((g) => g.lamps.length);
  const rooms = await read('room');
  // a zone with exactly the lamps of a room would only show them twice
  const every = await read('zone'), same = new Map(every.flatMap((z) => { const room = rooms.find((r) => r.lamps.join() === z.lamps.join()); return room ? [[z.id, room.id] as const] : []; }));
  return { lamps, groups: [...rooms, ...every.filter((z) => !same.has(z.id))], plugs, same };
}

const shade = z.object({ color: z.object({ xy: point }).optional(), color_temperature: z.object({ mirek: z.number().nullish() }).optional() });
const scenes = z.object({ data: z.array(z.object({
  id: z.string(), metadata: z.object({ name: z.string() }), group: reference, auto_dynamic: z.boolean().optional(), status: z.object({ active: z.string().optional() }).optional(),
  actions: z.array(z.object({ target: reference, action: shade })).default([]), palette: z.object({ color: z.array(shade).default([]), color_temperature: z.array(shade).default([]) }).optional()
})) });
const daily = z.object({ data: z.array(z.object({ id: z.string(), metadata: z.object({ name: z.string() }), group: reference, state: z.string().optional(), week_timeslots: z.array(z.object({ timeslots: z.array(z.object({ target: reference })) })).default([]) })) });
const tint = ({ color, color_temperature: white }: z.infer<typeof shade>) => (color ? [hexOf(color.xy)] : white?.mirek != null ? [whiteHex(white.mirek)] : []);

/** The themes on the bridge, by name. A theme that also switches a plug is left out. */
export async function readScenes(get: (resource: string) => Promise<unknown>, { plugs, same }: Lighting): Promise<LampScene[]> {
  const all = scenes.parse(await get('scene')).data, days = daily.parse(await get('smart_scene').catch(() => ({ data: [] }))).data;
  const safe = all.filter((s) => !s.actions.some((a) => plugs.has(a.target.rid))), risky = new Set(all.filter((s) => !safe.includes(s)).map((s) => s.id)), at = (id: string) => same.get(id) ?? id;
  return [
    ...safe.map((s) => {
      const own = [...s.palette?.color ?? [], ...s.palette?.color_temperature ?? []].flatMap(tint), now = s.status?.active ?? 'inactive';
      return { id: s.id, name: s.metadata.name, group: at(s.group.rid), active: now !== 'inactive', moving: now === 'dynamic_palette', moves: (s.palette?.color.length ?? 0) > 1, daily: false, colors: [...new Set(own.length ? own : s.actions.flatMap((a) => tint(a.action)))].slice(0, 5) };
    }),
    ...days.filter((d) => !d.week_timeslots.some((w) => w.timeslots.some((t) => risky.has(t.target.rid)))).map((d) => ({ id: d.id, name: d.metadata.name, group: at(d.group.rid), active: d.state === 'active', moving: false, moves: false, daily: true, colors: ['#dbe8ff', '#fff0d6', '#ffb35c'] }))
  ].sort(byName);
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
