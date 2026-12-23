import { randomUUID } from 'node:crypto';
import type { Command, Device } from '../../shared/types.ts';
import { Refused, type Chosen, type Dishwasher } from './homeconnect.ts';
import type { CommandLog } from './log.ts';

const MINUTE = 60_000;
/** Time for someone who wants to start it by hand after pressing the button. */
const PATIENCE = 3 * MINUTE;
/** An eco program easily takes five hours. Used when the machine does not tell, so that it is not done too late. */
const LONG_RUN = 5;
/** Bosch allows 1000 questions a day and reading takes 720, so look at a waiting machine only now and then. */
const LOOK_AGAIN = 30 * MINUTE;
/** How long a command stays valid. */
const VALID = 2 * MINUTE;
/** Pauses between the questions whether it worked. */
const CHECKS = [5_000, 15_000, 40_000];

/** When to start a run of this many hours. null while WattF does not know, for example without prices or at night. */
export type Moment = (hours: number) => number | null;

/**
 * Starts the dishwasher at the cheapest moment once someone has pressed "start op afstand". That press is the
 * permission, for one run: it has to be seen going from off to on. So WattF does nothing with a permission that is always on,
 * nothing right after it was restarted, and never tries a second time by itself.
 */
export class DishwasherStarter {
  /** Not armed at first: after a restart nobody knows how long the button has been on. */
  private pressed: number | 'used' | null = 'used';
  private busy = false;
  private again = 0;
  private options: { device: string; machine: Dishwasher; log: CommandLog; moment: Moment; hours?: number; clock?: () => number; wait?: (ms: number) => Promise<void> };

  constructor(options: DishwasherStarter['options']) { this.options = options; }

  /** After every successful read of the machine. */
  async seen(device: Device): Promise<void> {
    if (device.id !== this.options.device || this.busy) return;
    const { report } = device, now = this.now();
    if (report.remoteStart === false) { this.pressed = null; this.again = 0; return; }
    if (report.remoteStart !== true || this.pressed === 'used') return;
    // someone was first
    if (report.activity !== 'on' && report.activity !== 'off') { this.pressed = 'used'; return; }
    this.pressed ??= now;
    if (report.activity !== 'on' || report.door !== 'closed' || now - this.pressed < PATIENCE || now < this.again) return;
    this.busy = true;
    try { await this.plan(); } finally { this.busy = false; }
  }

  private async plan() {
    const { machine, moment } = this.options;
    // Bosch counts every question, so do not ask anything while no moment is possible
    if (moment(1) == null) return;
    this.again = this.now() + LOOK_AGAIN;
    const program = await machine.chosen();
    if (!program) {
      this.pressed = 'used';
      this.options.log.save({ ...this.command(this.now(), 'rule'), status: 'failed', reason: 'Er is nog geen programma gekozen' });
      return;
    }
    const start = moment(program.hours ?? this.options.hours ?? LONG_RUN);
    if (start == null) return;
    // further away than the machine can wait: look again at the next read
    const possible = start - program.longest * 1000;
    if (possible > this.now()) { this.again = Math.min(this.again, possible); return; }
    this.pressed = 'used';
    await this.send(program, start, 'rule');
  }

  /** Sends one start and finds out whether it worked. Never repeats: a start that got lost may still have arrived. */
  private async send(program: Chosen, start: number, by: Command['by']): Promise<Command> {
    const { machine, log } = this.options;
    let command = this.command(start, by);
    const update = (patch: Partial<Command>) => { command = { ...command, ...patch }; log.save(command); return command; };
    update({});
    let delay = 0;
    try {
      const obstacle = await machine.obstacle();
      if (obstacle) return update({ status: 'failed', reason: obstacle });
      if (this.now() > command.expires) return update({ status: 'expired', reason: 'Het duurde te lang' });
      const seconds = Math.max(0, start - this.now()) / 1000;
      delay = Math.min(program.longest, Math.round(seconds / program.step) * program.step);
      await machine.start(program, delay);
      update({ status: 'sent' });
    } catch (e) {
      if (e instanceof Refused) return update({ status: 'failed', reason: e.message });
      // no clear answer: the machine itself has to tell
    }
    for (const pause of CHECKS) {
      await (this.options.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms))))(pause);
      if (await machine.started(delay).catch(() => false)) return update({ status: 'confirmed' });
    }
    return update({ status: 'failed', reason: 'De vaatwasser meldt niet dat hij op het gevraagde moment start. Kijk even op de machine' });
  }

  private command(start: number, by: Command['by']): Command {
    const at = this.now();
    return { id: randomUUID(), device: this.options.device, action: 'start', start, by, at, expires: at + VALID, status: 'requested' };
  }

  private now() { return (this.options.clock ?? Date.now)(); }
}
