import type { TokenStore } from '../tokens.ts';
import type { Adapter } from './types.ts';
import { readPower, tvSession, TvSilent, type TvAddress } from './webos-session.ts';

/** LG webOS television. The TV asks for permission on screen while pairing; without a saved key WattF does not connect. */
export function webos(address: TvAddress, tokens: TokenStore): Adapter {
  const open = tvSession(address, tokens);
  return {
    via: 'LG webOS', everyMs: 30_000,
    read: () => open(async (request) => ({ activity: await readPower(request) })).catch((e: unknown) => {
      // a television that is really off does not answer at all
      if (e instanceof TvSilent) return { activity: 'off' as const };
      throw e;
    })
  };
}
