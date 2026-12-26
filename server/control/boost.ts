import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import { complain } from '../complain.ts';
import { PATIENCE, RAISE } from '../../shared/boost.ts';
import type { Boost } from '../../shared/types.ts';
import { rangeOf, type Target } from '../adapters/onecta.ts';
import { readJson, writeSafely } from '../tokens.ts';
import type { CommandLog } from './log.ts';
import type { OnectaControl } from './onecta.ts';

const MINUTE = 60_000;
/** This much later than agreed is still fine. After that the price and the need for hot water may be quite different. */
const LATE = 30 * MINUTE;
/** While the water heats up WattF looks this often, so that it is back at the old temperature in time. */
const LOOK = 5 * MINUTE;
/** Never longer than this, whatever the thermometer says. */
const LONGEST = 3 * 60 * MINUTE;
/** Setting it back did not work: try again after this, and every time twice as long. */
const RETRY = 15 * MINUTE, RETRY_MOST = 120 * MINUTE;
const OFF = 'Daikin bedienen staat uit', CHANGED = 'Iemand heeft de temperatuur van de boiler veranderd';
/** Requests to Daikin that a boost may take: a look every five minutes, two commands and a bit to spare. */
const REQUESTS = 60;

const file = z.object({
  boost: z.object({
    id: z.string(), at: z.number(), aim: z.number(), gain: z.number(), asked: z.boolean(), state: z.enum(['planned', 'heating', 'ending', 'ended']),
    outcome: z.enum(['done', 'stopped', 'missed', 'failed']).optional(), reason: z.string().optional(), before: z.number().optional(), started: z.number().optional(),
    water: z.number().optional(), command: z.string().optional(), ended: z.number().optional(), stuck: z.boolean().optional()
  }).nullable(),
  /** Someone said no: no question before this moment. */
  quiet: z.number()
});

interface Options {
  /** null keeps nothing, for tests. */
  dir: string | null;
  control: Pick<OnectaControl, 'set' | 'look' | 'left' | 'busy' | 'settled'>;
  log: CommandLog;
  /** Whether someone has operating turned on. */
  allowed: () => boolean;
  clock: () => number;
  done?: (boost: Boost) => void;
}

/**
 * Heats the water once at a moment that someone chose: sets the boiler warmer, waits until the water is warm and sets it back
 * to what it was. Remembers where it is, so that the boiler never stays warmer because WattF was restarted in between.
 */
export class BoostRunner {
  private options: Options;
  private state: z.infer<typeof file> = { boost: null, quiet: 0 };
  private going: Promise<void> | null = null;
  private looked = 0;
  /** The boost that someone stopped while it was busy. */
  private stopping: string | null = null;
  private again = { at: 0, wait: RETRY };

  constructor(options: Options) {
    this.options = options;
    const saved = options.dir ? file.safeParse(readJson(join(options.dir, 'boost.json'))) : null;
    if (saved?.success) this.state = saved.data;
  }

  get current(): Boost | null { const { boost } = this.state; return boost && this.stopping === boost.id ? { ...boost, stopping: true } : boost; }
  get quiet() { return this.state.quiet; }

  /** false while one is going on. A planned one is replaced. */
  plan(wish: Pick<Boost, 'at' | 'aim' | 'gain' | 'asked'>): boolean {
    const { state } = this.state.boost ?? {};
    if (state === 'heating' || state === 'ending' || this.going) return false;
    this.again = { at: 0, wait: RETRY };
    this.looked = 0;
    // what cannot be remembered is not started either
    this.write({ boost: { ...wish, id: randomUUID(), state: 'planned' }, quiet: this.state.quiet });
    return true;
  }

  decline(until: number) { this.write({ ...this.state, quiet: until }); }

  /** Someone changed their mind. A boiler that is already warmer goes back first. */
  cancel(id: string) {
    const b = this.state.boost;
    if (b?.id !== id) return;
    // it is over, and someone has read how it went
    if (b.state === 'ended') return this.write({ ...this.state, boost: null });
    // while the start is under way it is not known yet what there is to undo
    if (b.state === 'planned' && !this.going) this.write({ ...this.state, boost: null });
    else if (b.state === 'planned' || b.state === 'heating') this.stopping = id;
  }

  /** What Daikin reported in between. With operating off WattF undoes nothing, so this shows that someone did it. */
  seen(target: number | undefined) {
    const { allowed, control, clock } = this.options, b = this.state.boost;
    if (!b || (b.state !== 'heating' && b.state !== 'ending') || this.going || control.busy || allowed()) return;
    // right after a command Daikin still reports the temperature of before
    if (target != null && target !== RAISE && clock() - b.started! > LOOK) this.end(b, 'stopped', CHANGED);
  }

  /** Does what is due now. Called every minute. */
  tick(): Promise<void> {
    return (this.going ??= this.step().catch((e: unknown) => complain('Extra verwarmen', e)).finally(() => { this.going = null; }));
  }

  private async step() {
    const b = this.state.boost, { control, log, allowed, clock } = this.options, now = clock();
    if (!b || b.state === 'ended') return;
    if (b.state === 'planned') return this.begin(b, now);
    // turned off means that WattF sends nothing at all, also not to undo. The screen says what is left to do
    if (!allowed() || control.busy) return;
    if (b.state === 'ending') return this.back(b, now);
    if (this.stopping === b.id) { this.stopping = null; return this.finish(b, 'stopped'); }
    const sent = b.command ? log.find(b.command) : null, since = now - b.started!;
    if (sent?.status === 'failed' || sent?.status === 'expired') return this.finish(b, 'failed', sent.reason);
    if (now - this.looked < LOOK) return;
    this.looked = now;
    const target = await this.look();
    if (target?.set && target.set.value !== RAISE) return this.end(b, 'stopped', CHANGED);
    const water = target?.water;
    if (water != null && water >= b.aim) return this.finish(b, 'done');
    if (water != null && b.water != null && since >= PATIENCE && water < b.water + 1) return this.finish(b, 'failed', 'De warmtepomp begon niet. Waarschijnlijk was het water nog warm genoeg');
    if (since >= LONGEST) return this.finish(b, 'failed', `Na drie uur was het water nog geen ${b.aim} graden`);
  }

  private async begin(b: Boost, now: number) {
    const { control, allowed } = this.options;
    if (now < b.at) return;
    if (now - b.at > LATE) return this.end(b, 'missed', b.reason ?? 'WattF stond uit, of je computer sliep');
    if (!allowed()) return this.end(b, 'missed', OFF);
    if (control.busy) return;
    const target = await this.look();
    if (control.left() < REQUESTS) return this.end(b, 'missed', 'Daikin laat vandaag te weinig verzoeken meer toe');
    if (!target) return this.keep({ ...b, reason: 'Daikin was niet bereikbaar' });
    const { set } = target;
    if (!set?.settable || (rangeOf(set, 'tank')?.max ?? 0) < RAISE || set.value >= RAISE) return this.end(b, 'missed', set && set.value >= RAISE ? `De boiler staat al op ${set.value} graden` : 'De temperatuur van de boiler is nu niet te wijzigen');
    if (this.stopping === b.id) { this.stopping = null; return this.write({ ...this.state, boost: null }); }
    // remembered before it is sent: whatever happens next, WattF knows what to go back to
    const next: Boost = { ...b, reason: undefined, state: 'heating', before: set.value, started: now, water: target.water };
    this.keep(next);
    this.looked = now;
    const command = await control.set({ target: RAISE }, 'rule', { allowed: () => allowed() && this.stopping !== b.id, expected: set.value });
    if (command?.kept === 'off') {
      if (allowed()) { this.stopping = null; return this.write({ ...this.state, boost: null }); }
      return this.end(b, 'missed', OFF);
    }
    // someone chose another temperature just now: the next minute it begins again, and remembers that one
    if (!command || command.kept === 'changed') return this.keep(b);
    // refused, so nothing has changed and there is nothing to undo
    if (command.status === 'failed' || command.status === 'expired') return this.end(b, 'failed', command.reason);
    this.keep({ ...next, command: command.id });
  }

  /** Back to the temperature of before, and only over once Daikin reports that. */
  private async back(b: Boost, now: number) {
    const { control, allowed } = this.options;
    if (now < this.again.at) return;
    const wait = (stuck: boolean) => { this.again = { at: now + this.again.wait, wait: Math.min(RETRY_MOST, this.again.wait * 2) }; this.keep({ ...b, stuck }); };
    const target = await this.look();
    if (!target?.set) return wait(true);
    // back already, or someone chose another temperature: that stays
    if (target.set.value !== RAISE) return this.end(b, b.outcome!, b.reason ?? (target.set.value === b.before ? undefined : CHANGED));
    const command = await control.set({ target: b.before!, back: true }, 'rule', { allowed, expected: RAISE });
    if (command?.kept === 'changed') return this.end(b, b.outcome!, b.reason ?? CHANGED);
    // it goes back as soon as someone turns operating on again
    if (command?.kept === 'off') return;
    await control.settled;
    if (command && this.options.log.find(command.id)?.status === 'confirmed') return this.end(b, b.outcome!, b.reason);
    wait(true);
  }

  private async look(): Promise<Target | null> {
    const target = await this.options.control.look().catch(() => null);
    return target?.up ? target : null;
  }

  private finish(b: Boost, outcome: Boost['outcome'], reason?: string) {
    this.again = { at: 0, wait: RETRY };
    this.keep({ ...b, state: 'ending', outcome, reason });
    return this.back(this.state.boost!, this.options.clock());
  }

  private end(b: Boost, outcome: Boost['outcome'], reason?: string) {
    this.stopping = null;
    const ended: Boost = { ...b, state: 'ended', outcome, reason, stuck: undefined, ended: this.options.clock() };
    this.keep(ended);
    this.options.done?.(ended);
  }

  private keep(boost: Boost) { this.write({ ...this.state, boost }); }

  private write(next: z.infer<typeof file>) {
    if (this.options.dir) writeSafely(join(this.options.dir, 'boost.json'), JSON.stringify(next));
    this.state = next;
  }
}
