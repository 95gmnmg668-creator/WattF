import { localHour } from '../../shared/time.ts';
import type { Command, StartLook, StartProgram } from '../../shared/types.ts';
import { HttpError } from '../adapters/homeconnect-session.ts';
import { last, programName } from '../adapters/homeconnect.ts';
import { startOnce, stateOf, stopOnce, LONG_RUN, OTHER } from './dishwasher.ts';
import type { Chosen, Dishwasher, Offer } from './homeconnect.ts';
import type { CommandLog } from './log.ts';

const EXTRAS: Record<string, string> = {
  ExtraDry: 'Extra droog', HygienePlus: 'Hygiëne Plus', IntensivZone: 'Intensieve zone', VarioSpeedPlus: 'SpeedPerfect Plus', HalfLoad: 'Halve belading', BrillianceDry: 'Glansdrogen', EcoDry: 'Zuinig drogen', SilenceOnDemand: 'Extra stil'
};
/** Closer than this a later start is not worth choosing. */
const SOON = 5 * 60_000;
/** A waiting start this close may begin while the order to take it back is under way, and that would stop the program. */
const CLOSE = 2 * 60_000;

/** A cheaper moment for a run of this many hours, if there is one. */
export type Cheaper = (hours: number) => { at: number; gain: number } | null;

/** Why someone at the screen cannot start, in words for a person. Nothing was sent. */
export class NotNow extends Error {}

/** Hours of a run when the machine does not tell. Eco comes from the data sheet of Bosch, the others are estimates on the long side. */
const TYPICAL: Record<string, number> = { Eco50: 3 + 55 / 60, Auto1: 2.5, Auto2: 2.5, Auto3: 3, Kurz60: 1.5, Quick45: 1, Quick65: 1.25, Intensiv70: 2.75, NightWash: 4.5 };
const isDry = (key: string) => last(key) === 'ExtraDry';
const isEco = (key: string) => last(key) === 'Eco50';
const isAuto = (key: string) => /^Auto\d$/.test(last(key));
const isNight = (ms: number) => localHour(ms) >= 23 || localHour(ms) < 7;

type OnMachine = Awaited<ReturnType<Dishwasher['selected']>>;
/** Belongs to one program with its extras, and to what was on the machine when someone looked. */
const idOf = (c: Chosen, machine: OnMachine) => JSON.stringify([c.key, [...c.extras].sort(), stateOf(machine)]);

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
 * exactly that. Proposes Eco at night and Auto by day, with extra dry whenever the program
 * has it. The same goes for stopping. If the program on the machine changed in the meantime, nothing is sent.
 */
export class StartButton {
  private busy = false;
  /** What the screens were shown, by id. */
  private shown = new Map<string, Chosen>();
  private options: { device: string; machine: Dishwasher; log: CommandLog; cheaper: Cheaper; hours?: number; clock?: () => number; wait?: (ms: number) => Promise<void>; /** Called when it is known whether it worked. */ done?: () => void; /** Called when a stop was sent and again when it worked: what ends now is not clean. */ stopped?: () => void };

  constructor(options: StartButton['options']) { this.options = options; }

  /** Asks the machine whether it can start and what, now or at `at`. Changes nothing. */
  async look(at?: number | null): Promise<StartLook> {
    const { machine } = this.options;
    try {
      const obstacle = await machine.obstacle();
      if (obstacle) return { obstacle };
      const onMachine = await machine.selected();
      let offers = await machine.offers();
      if (!offers.length) {
        const only = await machine.chosen();
        if (!only) return { obstacle: 'Kies eerst een programma op de vaatwasser.' };
        offers = [{ ...only, possible: only.extras }];
      }
      this.shown.clear();
      const order = (key: string) => (isAuto(key) ? 0 : isEco(key) ? 1 : 2);
      const all = offers.sort((a, b) => order(a.key) - order(b.key)).map((o) => ({ key: o.key, program: this.show(o, onMachine) }));
      const eco = all.find((p) => isEco(p.key))?.program, auto = all.find((p) => isAuto(p.key))?.program;
      const suggested = (isNight(at ?? this.now()) ? eco : auto) ?? all.find((p) => p.key === onMachine?.key)?.program ?? all[0]!.program;
      // whatever else is set on the machine is not part of the promise of the round button
      const plain = offers.find((o) => isAuto(o.key) && o.possible.some(isDry));
      return {
        obstacle: null, programs: all.map((p) => p.program), suggested: suggested.id, quick: !plain ? null : auto?.dry && auto.extras.length === 1 ? auto.id : this.show({ ...plain, possible: plain.possible.filter(isDry) }, onMachine).id, machine: onMachine && programName(onMachine.key),
        tonight: eco && eco !== suggested && suggested.later && eco.later && isNight(suggested.later.at) && isNight(eco.later.at) ? eco.id : null
      };
    } catch (e) { throw inWords(e); }
  }

  private show(offer: Offer, onMachine: OnMachine): StartProgram {
    const { key, longest, step, possible } = offer, extras = possible.filter((e) => isDry(e) || onMachine?.extras.includes(e));
    // the machine only tells how long its own choice takes
    const same = onMachine?.key === key && extras.length === onMachine.extras.length, told = same ? onMachine.hours : null;
    const hours = told ?? TYPICAL[last(key)] ?? null, chosen: Chosen = { key, hours, longest, step, extras }, id = idOf(chosen, onMachine);
    this.shown.set(id, chosen);
    const later = this.options.cheaper(hours ?? this.options.hours ?? LONG_RUN), wait = later ? later.at - this.now() : 0;
    return {
      id, name: programName(key), extras: extras.map((e) => EXTRAS[last(e)] ?? last(e)), dry: extras.some(isDry), hours, exact: told != null,
      later: later && wait >= SOON && wait <= longest * 1000 ? later : null
    };
  }

  /** Starts what someone confirmed, now or at `at`. Comes back once it is sent; whether it worked follows in the log. */
  async start(program: string, at: number | null): Promise<Command> {
    if (this.busy) throw new NotNow('Er is al een opdracht onderweg.');
    this.busy = true;
    const { device, machine, log, wait, done } = this.options;
    try {
      const c = this.shown.get(program);
      if (!c) throw new NotNow('Kijk het nog even na, dan kan hij starten.');
      const still = async () => (idOf(c, await machine.selected()) === program ? null : `${OTHER} Kijk het nog even na.`), changed = await still();
      if (changed) throw new NotNow(changed);
      const now = this.now();
      if (at != null && (at <= now || at - now > c.longest * 1000)) throw new NotNow('Dat moment kan niet meer. Kijk het nog even na.');
      return await new Promise<Command>((resolve, reject) => {
        startOnce({ device, machine, log, now: () => this.now(), wait, still, sent: resolve }, c, at ?? now, 'person').then(resolve, reject).finally(() => { this.busy = false; done?.(); });
      });
    } catch (e) {
      this.busy = false;
      throw inWords(e);
    }
  }

  /**
   * Stops what someone confirmed: the program that runs, or the start that still waits. If the waiting program began in the
   * meantime, nothing is sent. Comes back once it is sent, like a start.
   */
  async stop(washing: boolean): Promise<Command> {
    if (this.busy) throw new NotNow('Er is al een opdracht onderweg.');
    this.busy = true;
    const { device, machine, log, wait, done, stopped } = this.options;
    try {
      // first when it begins, so that what it does now is the last thing asked before sending
      const left = washing ? null : await machine.left(), begins = left == null ? null : this.now() + left * 1000;
      const { what, obstacle } = await machine.going();
      if (what === 'stopping') throw new NotNow('De vaatwasser is al aan het stoppen.');
      if (what === 'unknown') throw new NotNow('De vaatwasser zegt niet of hij bezig is. Kijk even op de machine.');
      if (!what) throw new NotNow('De vaatwasser is niet meer bezig.');
      if ((what === 'washing') !== washing) throw new NotNow(washing ? 'Het programma loopt nog niet. Kijk het nog even na.' : 'Het programma is net begonnen. Kijk het nog even na.');
      if (obstacle) throw new NotNow(obstacle);
      if (begins != null && begins - this.now() < CLOSE) throw new NotNow('De vaatwasser begint zo. Wacht tot hij loopt, dan kun je hem stoppen.');
      return await new Promise<Command>((resolve, reject) => {
        stopOnce({ device, machine, log, now: () => this.now(), wait, sent: (c) => { stopped?.(); resolve(c); } }, washing)
          .then((c) => { if (c.status === 'confirmed') stopped?.(); resolve(c); }, reject).finally(() => { this.busy = false; done?.(); });
      });
    } catch (e) {
      this.busy = false;
      // the screen still shows the old state
      done?.();
      throw inWords(e);
    }
  }

  private now() { return (this.options.clock ?? Date.now)(); }
}
