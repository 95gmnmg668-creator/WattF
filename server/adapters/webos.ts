import LGTV from 'lgtv2';
import type { Activity, Report } from '../../shared/types.ts';
import type { TokenStore } from '../tokens.ts';
import type { Adapter } from './types.ts';

const ACTIVITY: Record<string, Activity> = { Active: 'on', 'Screen Off': 'on', 'Screen Saver': 'on', 'Active Standby': 'standby', Suspend: 'standby', 'Power Off': 'off' };
const UNREACHABLE = /ECONNREFUSED|EHOSTUNREACH|EHOSTDOWN|ETIMEDOUT|ENETUNREACH|timeout|timed out/i;

/** LG webOS television. The TV asks for permission on screen while pairing; without a saved key WattF does not connect. */
export function webos({ host, port, secure }: { host: string; port?: number; secure?: boolean }, tokens: TokenStore): Adapter {
  const id = `webos:${host}`;
  return {
    via: 'LG webOS', everyMs: 30_000,
    read: () => new Promise<Report>((resolve, reject) => {
      const saved = tokens.get(id);
      if (!saved) return reject(new Error('nog niet gekoppeld'));
      const tv = new LGTV({ host, port, secure, clientKey: saved.access, saveKey: (_key, done) => done(), reconnect: false, learnMac: false, timeout: 4000, handshakeTimeout: 4000 });
      let settled = false;
      const finish = (act: () => void) => { if (!settled) { settled = true; tv.disconnect(); act(); } };
      // a television that is really off does not answer at all
      tv.on('error', (e: Error & { code?: string }) => finish(() => (UNREACHABLE.test(`${e.code} ${e.message}`) ? resolve({ activity: 'off' }) : reject(e))));
      // the saved key is no longer valid: stop, instead of keeping a question on the screen
      tv.on('prompt', () => finish(() => reject(new Error('koppel de tv opnieuw'))));
      tv.on('connect', () => {
        tv.request('ssap://com.webos.service.tvpower/power/getPowerState')
          .then((r: { state?: string }) => finish(() => resolve({ activity: ACTIVITY[r.state ?? ''] ?? 'unknown' })), (e: Error) => finish(() => reject(e)));
      });
    })
  };
}
