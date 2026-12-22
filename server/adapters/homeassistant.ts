import { z } from 'zod';
import type { Activity, Report } from '../../shared/types.ts';
import { localJson } from './http.ts';
import type { Adapter } from './types.ts';

const entity = z.object({ state: z.string(), attributes: z.object({ unit_of_measurement: z.string().optional(), current_temperature: z.number().nullish(), temperature: z.number().nullish() }) });
type Entities = Partial<Record<'state' | 'power' | 'temperature' | 'target' | 'importKwh' | 'exportKwh', string>>;

const ACTIVITY: Record<string, Activity> = {
  on: 'on', off: 'off', standby: 'standby', idle: 'on', playing: 'running', paused: 'on', heat: 'on', cool: 'on', auto: 'on', heat_cool: 'on', heat_pump: 'on', performance: 'on', eco: 'on', run: 'running', ready: 'on', finished: 'finished'
};

/** Any device that Home Assistant already knows, through its REST API. Only reads states. */
export function homeassistant({ url, token, entities }: { url: string; token: string; entities: Entities }): Adapter {
  const get = async (id: string) => entity.parse(await localJson(`${url.replace(/\/$/, '')}/api/states/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${token}` } }));
  return {
    via: 'Home Assistant', everyMs: 15_000,
    async read() {
      const keys = Object.keys(entities) as (keyof Entities)[];
      const found = await Promise.all(keys.map((k) => get(entities[k]!)));
      return parseEntities(Object.fromEntries(keys.map((k, i) => [k, found[i]!])));
    }
  };
}

export function parseEntities(found: Partial<Record<keyof Entities, z.infer<typeof entity>>>): Report {
  const report: Report = {};
  // "unknown" and "unavailable" are not numbers, so they stay unknown here as well
  const value = (key: keyof Entities, factor: Record<string, number> = {}) => {
    const e = found[key];
    if (!e || e.state.trim() === '' || Number.isNaN(Number(e.state))) return undefined;
    return Number(e.state) * (factor[e.attributes.unit_of_measurement ?? ''] ?? 1);
  };
  if (found.state) {
    if (found.state.state === 'unavailable') throw new Error('Home Assistant kan het apparaat niet bereiken');
    report.activity = ACTIVITY[found.state.state] ?? 'unknown';
  }
  const power = value('power', { kW: 1000 });
  if (power !== undefined) report.power = { value: power, quality: 'reported' };
  // climate and water heater entities carry both temperatures themselves
  report.temperature = value('temperature') ?? found.state?.attributes.current_temperature ?? undefined;
  report.target = value('target') ?? found.state?.attributes.temperature ?? undefined;
  report.importKwh = value('importKwh', { Wh: 0.001, MWh: 1000 });
  report.exportKwh = value('exportKwh', { Wh: 0.001, MWh: 1000 });
  return report;
}
