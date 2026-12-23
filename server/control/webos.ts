import { randomUUID } from 'node:crypto';
import { isDenied, readPower, tvSession, TvSilent, type TvAddress } from '../adapters/webos-session.ts';
import type { Command } from '../../shared/types.ts';
import type { TokenStore } from '../tokens.ts';
import type { CommandLog } from './log.ts';

/** How long a command stays valid. */
const VALID = 10_000;
/** A television at home that is on answers well within this. */
const ANSWER = 2000;
/** Pauses between the questions whether it worked. Switching off takes a few seconds. */
const CHECKS = [500, 1500, 3000, 4000];
/** After this long someone at the screen hears that it did not work. */
const PATIENCE = 12_000;

const DENIED = 'De tv weigert, of kent WattF niet meer. Koppel hem opnieuw';

/** Switches off an LG television. It cannot switch one on. Kept apart from the adapter, so that reading can never change anything. */
export class Television {
  private options: TvAddress & { device: string; tokens: TokenStore; log: CommandLog; wait?: (ms: number) => Promise<void>; answer?: number };
  private open: ReturnType<typeof tvSession>;
  private busy: Promise<Command> | null = null;

  constructor(options: Television['options']) {
    this.options = options;
    this.open = tvSession(options, options.tokens, options.answer ?? ANSWER);
  }

  /** A second tap while the first is still going on does nothing extra. */
  turnOff(by: Command['by']): Promise<Command> {
    return (this.busy ??= this.send(by).finally(() => { this.busy = null; }));
  }

  private async send(by: Command['by']): Promise<Command> {
    const { log, device } = this.options, asked = Date.now();
    let command: Command = { id: randomUUID(), device, action: 'off', start: asked, by, at: asked, expires: asked + VALID, status: 'requested' };
    const update = (patch: Partial<Command>) => { command = { ...command, ...patch }; log.save(command); return command; };
    update({});
    /** `gone`: the television closed the connection, as it does while it switches off. */
    let after: 'accepted' | 'gone' | 'silent' | Command;
    try {
      after = await this.open(async (request) => {
        // the same command switches some televisions on when they are in standby, so look right before sending
        const now = await readPower(request);
        if (now === 'standby' || now === 'off') return update({ status: 'confirmed', reason: 'Hij stond al uit, dus WattF heeft niets verstuurd' });
        if (now !== 'on') return update({ status: 'failed', reason: 'De tv zegt niet of hij aan is, dus WattF heeft niets verstuurd' });
        if (Date.now() > command.expires) return update({ status: 'expired', reason: 'Het duurde te lang' });
        try {
          await request('ssap://system/turnOff');
          update({ status: 'sent' });
          return 'accepted' as const;
        } catch (e) {
          if (isDenied(e)) return update({ status: 'failed', reason: DENIED });
          if ((e as { code?: string }).code === 'ESSAP') return update({ status: 'failed', reason: `De tv weigert: ${(e as Error).message}` });
          // no clear answer, so the command may have arrived: look, but do not send it again
          return /closed/.test((e as Error).message) ? 'gone' as const : 'silent' as const;
        }
      });
    } catch (e) {
      return update({ status: 'failed', reason: isDenied(e) ? DENIED : /gekoppeld/.test((e as Error).message) ? 'De tv is nog niet gekoppeld' : 'De tv antwoordt niet. Misschien staat hij al uit' });
    }
    if (typeof after === 'object') return after;
    for (const pause of CHECKS) {
      if (Date.now() - asked > PATIENCE) break;
      await this.wait(pause);
      const now = await this.open(readPower).catch((e: unknown) => (e instanceof TvSilent ? 'silent' as const : null));
      if (now === 'standby' || now === 'off' || (now === 'silent' && after !== 'silent')) return update({ status: 'confirmed' });
      if (now === 'silent') return update({ status: 'failed', reason: 'De tv antwoordt niet meer. Kijk of hij uit is' });
    }
    return update({ status: 'failed', reason: 'De tv meldt niet dat hij uit is' });
  }

  private wait(ms: number): Promise<void> { return this.options.wait?.(ms) ?? new Promise((r) => setTimeout(r, ms)); }
}
