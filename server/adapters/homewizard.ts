import { z } from 'zod';
import type { Report } from '../../shared/types.ts';
import { baseUrl, localJson } from './http.ts';
import type { Adapter } from './types.ts';

const v1 = z.object({ active_power_w: z.number(), total_power_import_kwh: z.number().optional(), total_power_export_kwh: z.number().optional() });
const v2 = z.object({ power_w: z.number(), energy_import_kwh: z.number().optional(), energy_export_kwh: z.number().optional() });

/** P1 meter and Energy Socket. Uses API v2 when a token is configured, v1 otherwise. */
export function homewizard({ host, token }: { host: string; token?: string }): Adapter {
  return {
    via: 'HomeWizard', everyMs: 5000,
    async read(): Promise<Report> {
      if (token) {
        const m = v2.parse(await localJson(`${baseUrl(host, 'https')}/api/measurement`, { headers: { authorization: `Bearer ${token}`, 'x-api-version': '2' } }));
        return { power: { value: m.power_w, quality: 'measured' }, importKwh: m.energy_import_kwh, exportKwh: m.energy_export_kwh };
      }
      const m = v1.parse(await localJson(`${baseUrl(host, 'http')}/api/v1/data`));
      return { power: { value: m.active_power_w, quality: 'measured' }, importKwh: m.total_power_import_kwh, exportKwh: m.total_power_export_kwh };
    }
  };
}
