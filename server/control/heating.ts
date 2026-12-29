import { join } from 'node:path';
import { z } from 'zod';
import { complain } from '../complain.ts';
import { endOf, shiftAt } from '../../shared/heating.ts';
import type { HeatingShift, HeatingTip } from '../../shared/types.ts';
import { rangeOf, type Target } from '../adapters/onecta.ts';
import { readJson, writeSafely } from '../tokens.ts';
import type { CommandLog } from './log.ts';
import type { OnectaControl } from './onecta.ts';

const MINUTE = 60_000;
/** With less than this left of the agreed hours it is not worth beginning any more. */
const WORTH = 30 * MINUTE;
/** Something did not work: try again after this, and every time twice as long. */
const RETRY = 5 * MINUTE, RETRY_MOST = 30 * MINUTE;
/** A command without a confirmation may still arrive for this long. */
const UNDERWAY = 10 * MINUTE;
/** Requests to Daikin that have to be left before the heating is changed, so that it can also go back. */
const REQUESTS = 30;
const OFF = 'Daikin bedienen staat uit', CHANGED = 'De thermostaat staat anders dan toen je ja zei. Dat blijft zo', AWAY = 'WattF stond uit, of Daikin was niet bereikbaar';

const block = z.object({ start: z.number(), end: z.number() }).nullable();
const file = z.object({
  shift: z.object({
    id: z.string(), target: z.number(), warm: block, rest: block, usual: z.number(), cost: z.number(), gain: z.number(), price: z.number(),
    held: z.number(), sent: z.object({ to: z.number(), at: z.number() }).optional(), tried: z.number().optional(), did: z.array(z.number()),
    state: z.enum(['agreed', 'ending', 'ended']), outcome: z.enum(['done', 'stopped', 'missed']).optional(), reason: z.string().optional(), ended: z.number().optional(), stuck: z.boolean().optional()
  }).nullable(),
  /** Someone said no: no question before this moment. Older versions also kept quiet after a yes that was called off, in `quiet`. */
  declined: z.number().default(0)
});

interface Options {
  /** null keeps nothing, for tests. */
  dir: string | null;
  control: Pick<OnectaControl, 'set' | 'look' | 'left' | 'busy' | 'settled'>;
  log: CommandLog;
  /** Whether someone has operating turned on. */
  allowed: () => boolean;
  clock: () => number;
  done?: (shift: HeatingShift) => void;
}

/**
 * Sets the thermostat half a degree warmer and cooler in the hours that someone agreed to, and back to what it was after
 * each of them. Remembers what it set, so that the heating also ends well after a restart or without internet for a while.
 * A temperature that WattF did not set itself was chosen by someone, or by a schedule at Daikin, and stays.
 */
export class HeatingRunner {
  private options: Options;
  private state: z.infer<typeof file> = { shift: null, declined: 0 };
  private going: Promise<void> | null = null;
  private again: { at: number; wait: number; /** The temperature that did not work out. */ to?: number } = { at: 0, wait: RETRY };
  /** Daikin reported something else than expected, so look now. */
  private odd = false;

  constructor(options: Options) {
    this.options = options;
    const saved = options.dir ? file.safeParse(readJson(join(options.dir, 'heating.json'))) : null;
    if (saved?.success) this.state = saved.data;
  }

  get current(): HeatingShift | null { return this.state.shift; }
  get quiet() { return this.state.declined; }

  /** false while an earlier one still has to finish. */
  plan({ id, target, warm, rest, usual, cost, gain, price }: Omit<HeatingTip, 'answer' | 'asks'>): boolean {
    const before = this.state.shift;
    if ((before && before.state !== 'ended') || this.going) return false;
    this.again = { at: 0, wait: RETRY };
    this.odd = false;
    // what cannot be remembered is not started either
    this.write({ ...this.state, shift: { id, target, warm, rest, usual, cost, gain, price, held: target, did: [], state: 'agreed' } });
    return true;
  }

  decline(until: number) { this.write({ ...this.state, declined: until }); }

  /** Someone changed their mind, or has read how it went. What WattF changed goes back first. */
  cancel(id: string) {
    const s = this.state.shift;
    if (s?.id !== id) return;
    if (s.state === 'ended') this.write({ ...this.state, shift: null });
    else if (s.state === 'agreed') this.finish('stopped');
  }

  /** What Daikin reported in between. It may be older than the last command, so this only makes WattF look for itself. */
  seen(target: number | undefined) {
    const s = this.state.shift;
    if (!s || s.state === 'ended' || !moved(s) || this.going || this.options.control.busy) return;
    if (target != null && target !== s.held) this.odd = true;
  }

  /** Does what is due now. Called every minute. */
  tick(): Promise<void> {
    return (this.going ??= this.step().catch((e: unknown) => complain('Verwarming verschuiven', e)).finally(() => { this.going = null; }));
  }

  private async step() {
    const s = this.state.shift, { control, allowed, clock } = this.options, now = clock();
    if (!s || s.state === 'ended') return;
    if (s.state === 'agreed' && now >= endOf(s)) this.finish(blocks(s).every((b) => s.did.includes(b.start)) ? 'done' : 'missed');
    if (this.over()) return;
    const wanted = this.wanted(now);
    if (!this.odd && wanted === s.held && !s.sent) return;
    if (!allowed()) {
      // turned off means that WattF sends nothing at all, also not to undo. The screen says what is left to do
      if (!moved(s)) return this.end('missed', OFF);
      if (!this.odd) return;
    }
    // sent, but not confirmed: it may still arrive, and there is nothing to do before the hours are over
    if (!this.odd && s.sent?.to === wanted && wanted !== s.target && s.held === s.target) return;
    // what comes next does not wait for what went wrong before
    if (this.again.to !== wanted) this.again = { at: 0, wait: RETRY, to: wanted };
    if (control.busy || (now < this.again.at && !this.odd)) return;
    const seen = await this.look();
    this.odd = false;
    if (!seen?.set) {
      if (seen && !moved(s)) return this.end('missed', 'De verwarming staat uit, of is nu niet te wijzigen');
      return this.later(AWAY);
    }
    await this.go(seen, seen.set.value, now);
  }

  /** `value`: what the thermostat is set to right now. */
  private async go({ set }: Target, value: number, now: number) {
    const { control, allowed, log } = this.options, s = this.state.shift!;
    if (s.sent?.to === value) this.arrived(value);
    else if (value !== s.held) {
      // someone put it back already
      if (s.state === 'ending' && value === s.target) return this.end(s.outcome!, s.reason);
      // before WattF did anything, a schedule may be just a little later than the clock
      if (!moved(s) && now - (this.block(now)?.start ?? 0) < WORTH) return this.later(CHANGED);
      return this.end('stopped', CHANGED);
    } else if (s.sent && value === s.target && this.wanted(now) === s.target) {
      if (now - s.sent.at < UNDERWAY) return this.later();
      this.keep({ sent: undefined });
    }
    if (this.over() || !allowed()) return;
    let wanted = this.wanted(now);
    if (value === wanted) return;
    if (wanted !== s.target) {
      const range = rangeOf(set!, 'home');
      const no = !range || wanted < range.min || wanted > range.max ? 'De verwarming is nu niet te wijzigen' : control.left() < REQUESTS ? 'Daikin laat vandaag te weinig verzoeken meer toe' : null;
      if (no) {
        this.finish('missed', no);
        if (this.over()) return;
        wanted = s.target;
      }
    }
    const shifting = wanted !== s.target, start = this.block(now)?.start;
    // Daikin did not confirm it the first time, or someone put it back at once. Asking again could overrule that person
    if (shifting && value === s.target && this.state.shift!.tried === start) return this.later();
    // remembered before it is sent: whatever happens next, WattF knows what it did itself
    this.keep({ sent: { to: wanted, at: now }, ...(shifting && { tried: start }) });
    const unsent = () => this.keep({ sent: undefined, ...(shifting && { tried: undefined }) });
    const command = await control.set({ target: wanted, ...(!shifting && { back: true as const }) }, 'rule', { allowed: () => allowed() && (!shifting || this.state.shift?.state === 'agreed'), expected: value });
    // someone was quicker, on the thermostat or on the screen: the next minute looks again
    if (!command || command.kept) return unsent();
    if (command.status === 'failed' || command.status === 'expired') { unsent(); return this.later(command.reason); }
    await control.settled;
    const { status } = log.find(command.id) ?? command;
    if (status !== 'confirmed') return this.later('Daikin bevestigde de opdracht niet');
    this.arrived(wanted);
    this.over();
  }

  /** What the thermostat has to be set to now. */
  private wanted(now: number) {
    const s = this.state.shift!;
    return s.state === 'agreed' && this.block(now) ? s.target + shiftAt(s, now) : s.target;
  }

  /** The agreed hours of this moment, unless there is too little left of them to begin. */
  private block(now: number) {
    const s = this.state.shift!, b = blocks(s).find(({ start, end }) => now >= start && now < end);
    return b && (s.did.includes(b.start) || s.tried === b.start || b.end - now >= WORTH) ? b : undefined;
  }

  private arrived(value: number) {
    const s = this.state.shift!, counts = value !== s.target && s.tried != null && !s.did.includes(s.tried);
    this.again = { at: 0, wait: RETRY };
    this.keep({ held: value, sent: undefined, stuck: undefined, did: counts ? [...s.did, s.tried!] : s.did });
  }

  /** Everything is as it was and nothing has to be done any more. */
  private over(): boolean {
    const s = this.state.shift!;
    if (s.state !== 'ending' || moved(s)) return false;
    this.end(s.outcome!, s.reason);
    return true;
  }

  private later(reason?: string) {
    this.again = { ...this.again, at: this.options.clock() + this.again.wait, wait: Math.min(RETRY_MOST, this.again.wait * 2) };
    const s = this.state.shift!;
    if (s.state === 'agreed' && reason) this.keep({ reason });
    if (moved(s) && this.wanted(this.options.clock()) === s.target && reason) this.keep({ stuck: true });
  }

  private async look(): Promise<Target | null> {
    const target = await this.options.control.look().catch(() => null);
    return target?.up ? target : null;
  }

  private finish(outcome: HeatingShift['outcome'], reason?: string) {
    this.again = { at: 0, wait: RETRY };
    this.keep({ state: 'ending', outcome, reason: reason ?? (outcome === 'missed' ? this.state.shift!.reason ?? AWAY : undefined) });
  }

  private end(outcome: HeatingShift['outcome'], reason?: string) {
    this.keep({ state: 'ended', outcome, reason, sent: undefined, stuck: undefined, ended: this.options.clock() });
    this.options.done?.(this.state.shift!);
    // nothing to tell: it went as agreed, or someone stopped it on the screen
    if (!reason) this.write({ ...this.state, shift: null });
  }

  private keep(patch: Partial<HeatingShift>) { this.write({ ...this.state, shift: { ...this.state.shift!, ...patch } }); }

  private write(next: z.infer<typeof file>) {
    if (this.options.dir) writeSafely(join(this.options.dir, 'heating.json'), JSON.stringify(next));
    this.state = next;
  }
}

const blocks = ({ warm, rest }: HeatingShift) => [warm, rest].filter((b) => b != null);
/** Whether the thermostat is, or may still get, away from where someone left it. */
const moved = (s: HeatingShift) => s.held !== s.target || !!s.sent;
