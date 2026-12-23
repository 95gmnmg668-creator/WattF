import LGTV from 'lgtv2';
import type { Activity } from '../../shared/types.ts';
import type { TokenStore } from '../tokens.ts';

export interface TvAddress { host: string; port?: number; secure?: boolean }
export type TvRequest = (uri: string) => Promise<Record<string, unknown>>;

const UNREACHABLE = /ECONNREFUSED|EHOSTUNREACH|EHOSTDOWN|ETIMEDOUT|ENETUNREACH|timeout|timed out/i;
const DENIED = /\b40[13]\b/;
const ACTIVITY: Record<string, Activity> = { Active: 'on', 'Screen Off': 'on', 'Screen Saver': 'on', 'Active Standby': 'standby', Suspend: 'standby', 'Power Off': 'off' };

/** The television does not answer at all, as it does when it is really off. */
export class TvSilent extends Error {}
/** The saved key is not, or no longer, good enough. */
export class TvDenied extends Error { constructor() { super('koppel de tv opnieuw'); } }

export const isDenied = (e: unknown) => e instanceof TvDenied || (e instanceof Error && DENIED.test(e.message));

/** What the television is doing. While it switches off it still says "Active" and tells the rest in `processing`. */
export async function readPower(request: TvRequest): Promise<Activity> {
  const { state, processing } = await request('ssap://com.webos.service.tvpower/power/getPowerState'), activity = ACTIVITY[String(state)] ?? 'unknown';
  return activity === 'on' && /power off|active standby|suspend/i.test(String(processing ?? '')) ? 'off' : activity;
}

/** Opens a connection with the saved key for each piece of work, only within the home network, and closes it again. */
export function tvSession({ host, port, secure }: TvAddress, tokens: TokenStore, wait = 4000) {
  /** A key that made the television ask for permission. Trying it again would put that question on the screen each time. */
  let refused: string | undefined;
  return <T>(work: (request: TvRequest) => Promise<T>) => new Promise<T>((resolve, reject) => {
    const saved = tokens.get(`webos:${host}`);
    if (!saved) return reject(new Error('nog niet gekoppeld'));
    if (saved.access === refused) return reject(new TvDenied());
    const tv = new LGTV({ host, port, secure, clientKey: saved.access, saveKey: (_key, done) => done(), reconnect: false, learnMac: false, timeout: wait, handshakeTimeout: wait });
    let settled = false, connected = false;
    const finish = (act: () => void) => { if (!settled) { settled = true; clearTimeout(limit); void tv.disconnect(); act(); } };
    const deny = () => finish(() => { refused = saved.access; reject(new TvDenied()); });
    // a television that accepts the connection but never answers
    const limit = setTimeout(() => finish(() => reject(new Error('geen antwoord'))), wait * 3);
    tv.on('error', (e: Error & { code?: string }) => {
      if (!connected && e.code === 'ESSAP' && DENIED.test(e.message)) deny();
      else finish(() => reject(!connected && UNREACHABLE.test(`${e.code} ${e.message}`) ? new TvSilent('geen antwoord') : e));
    });
    tv.on('prompt', deny);
    // the work hears by itself that the connection is gone
    tv.on('close', () => { if (!connected) finish(() => reject(new Error('verbinding verbroken'))); });
    tv.on('connect', () => {
      connected = true;
      work((uri) => tv.request(uri) as Promise<Record<string, unknown>>).then((r) => finish(() => resolve(r)), (e: Error) => finish(() => reject(e)));
    });
  });
}
