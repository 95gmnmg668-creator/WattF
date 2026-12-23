import { z } from 'zod';
import type { Report } from '../../shared/types.ts';
import { baseUrl, localJson } from './http.ts';
import type { Adapter } from './types.ts';

const count = z.number().nullish();
// what a meter sends depends on the meter: some only give a counter per tariff, many give no voltage
const v1 = z.object({
  active_power_w: z.number(), active_power_l1_w: count, active_power_l2_w: count, active_power_l3_w: count, total_power_import_kwh: count, total_power_export_kwh: count,
  total_power_import_t1_kwh: count, total_power_import_t2_kwh: count, total_power_export_t1_kwh: count, total_power_export_t2_kwh: count
});
const total = (all: number | null | undefined, ...parts: (number | null | undefined)[]) => all ?? (parts.every((p) => p != null) ? parts.reduce<number>((a, b) => a + b!, 0) : undefined);
/** Only the phases that exist: a small connection has one. */
const phases = (...watts: (number | null | undefined)[]) => { const all = watts.filter((w) => w != null); return all.length ? all : undefined; };
const v2 = z.object({ power_w: z.number(), power_l1_w: count, power_l2_w: count, power_l3_w: count, energy_import_kwh: count, energy_export_kwh: count });

/** P1 meter and Energy Socket. Uses API v2 when a token is configured, v1 otherwise. */
export function homewizard({ host, token }: { host: string; token?: string }): Adapter {
  return {
    via: 'HomeWizard', everyMs: 5000,
    async read(): Promise<Report> {
      if (token) {
        const m = v2.parse(await localJson(`${baseUrl(host, 'https')}/api/measurement`, { headers: { authorization: `Bearer ${token}`, 'x-api-version': '2' } }));
        return { power: { value: m.power_w, quality: 'measured' }, phases: phases(m.power_l1_w, m.power_l2_w, m.power_l3_w), importKwh: m.energy_import_kwh ?? undefined, exportKwh: m.energy_export_kwh ?? undefined };
      }
      const m = v1.parse(await localJson(`${baseUrl(host, 'http')}/api/v1/data`));
      return { power: { value: m.active_power_w, quality: 'measured' }, phases: phases(m.active_power_l1_w, m.active_power_l2_w, m.active_power_l3_w), importKwh: total(m.total_power_import_kwh, m.total_power_import_t1_kwh, m.total_power_import_t2_kwh),
        exportKwh: total(m.total_power_export_kwh, m.total_power_export_t1_kwh, m.total_power_export_t2_kwh) };
    }
  };
}
