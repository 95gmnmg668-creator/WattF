import { z } from 'zod';
import { baseUrl, localJson } from './http.ts';
import type { Adapter } from './types.ts';

const execution = z.object({ mode: z.string() });

/** Philips Hue Play HDMI Sync Box, local API. */
export function huesync({ host, token }: { host: string; token: string }): Adapter {
  return {
    via: 'Hue Sync Box', everyMs: 30_000,
    async read() {
      const { mode } = execution.parse(await localJson(`${baseUrl(host, 'https')}/api/v1/execution`, { headers: { authorization: `Bearer ${token}` } }));
      return { activity: mode === 'powersave' ? 'standby' : 'on' };
    }
  };
}
