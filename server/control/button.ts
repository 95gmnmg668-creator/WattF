import type { Command, StartLook } from '../../shared/types.ts';
import { HttpError } from '../adapters/homeconnect-session.ts';
import { last, programName } from '../adapters/homeconnect.ts';
import { startOnce, LONG_RUN } from './dishwasher.ts';
import type { Chosen, Dishwasher } from './homeconnect.ts';
import type { CommandLog } from './log.ts';

const EXTRAS: Record<string, string> = {
  ExtraDry: 'Extra droog', HygienePlus: 'Hygiëne Plus', IntensivZone: 'Intensieve zone', VarioSpeedPlus: 'SpeedPerfect Plus', HalfLoad: 'Halve belading', BrillianceDry: 'Glansdrogen', EcoDry: 'Zuinig drogen', SilenceOnDemand: 'Extra stil'
};
/** Closer than this a later start is not worth choosing. */
const SOON = 5 * 60_000;

/** A cheaper moment for a run of this many hours, if there is one. */
export type Cheaper = (hours: number) => { at: number; gain: number } | null;

/** Why someone at the screen cannot start, in words for a person. Nothing was sent. */
export class NotNow extends Error {}

const idOf = (c: Chosen) => JSON.stringify([c.key, [...c.extras].sort()]);

function inWords(e: unknown): NotNow {
  if (e instanceof NotNow) return e;
  const status = e instanceof HttpError ? e.status : 0, text = e instanceof Error ? e.message : '';
  if (status === 409) return new NotNow('Home Connect kan de vaatwasser niet bereiken. Staat hij aan?');
  if (status === 429) return new NotNow('Home Connect geeft vandaag geen antwoord meer. Start hem op de vaatwasser zelf.');
  if (status === 401 || status === 403 || /koppel/.test(text)) return new NotNow('Home Connect geeft geen toegang. Koppel de vaatwasser opnieuw.');
  return new NotNow('Home Connect antwoordt niet. Probeer het zo nog eens.');
}

/**
 * The start button on the screen. Never does anything by itself: someone first sees what would start and then confirms
 * exactly that. If the program changed in the meantime, nothing is sent.
 */
export class StartButton {
  private busy = false;
  private options: { device: string; machine: Dishwasher; log: CommandLog; cheaper: Cheaper; hours?: number; clock?: () => number; wait?: (ms: number) => Promise<void>; /** Called when it is known whether it worked. */ done?: () => void };

  constructor(options: StartButton['options']) { this.options = options; }

  /** Asks the machine whether it can start and what. Changes nothing. */
  async look(): Promise<StartLook> {
    const { machine } = this.options;
    try {
      const obstacle = await machine.obstacle();
      if (obstacle) return { obstacle };
      const c = await machine.chosen();
      if (!c) return { obstacle: 'Kies eerst een programma op de vaatwasser.' };
      const later = this.options.cheaper(c.hours ?? this.options.hours ?? LONG_RUN), wait = later ? later.at - this.now() : 0;
      return {
        obstacle: null, program: idOf(c), name: programName(c.key), extras: c.extras.map((e) => EXTRAS[last(e)] ?? last(e)), hours: c.hours,
        later: later && wait >= SOON && wait <= c.longest * 1000 ? later : null
      };
    } catch (e) { throw inWords(e); }
  }

  /** Starts what someone confirmed, now or at `at`. Comes back once it is sent; whether it worked follows in the log. */
  async start(program: string, at: number | null): Promise<Command> {
    if (this.busy) throw new NotNow('Er is al een start onderweg.');
    this.busy = true;
    const { device, machine, log, wait, done } = this.options;
    try {
      const c = await machine.chosen();
      if (!c || idOf(c) !== program) throw new NotNow('Er staat nu een ander programma op de vaatwasser. Kijk het nog even na.');
      const now = this.now();
      if (at != null && (at <= now || at - now > c.longest * 1000)) throw new NotNow('Dat moment kan niet meer. Kijk het nog even na.');
      return await new Promise<Command>((resolve, reject) => {
        startOnce({ device, machine, log, now: () => this.now(), wait, sent: resolve }, c, at ?? now, 'person').then(resolve, reject).finally(() => { this.busy = false; done?.(); });
      });
    } catch (e) {
      this.busy = false;
      throw inWords(e);
    }
  }

  private now() { return (this.options.clock ?? Date.now)(); }
}
