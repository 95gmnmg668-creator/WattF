import { randomUUID } from 'node:crypto';
import { complain } from '../complain.ts';
import { rangeOf, targetIn, type Part, type Target } from '../adapters/onecta.ts';
import { onectaSession, type OnectaOptions, type OnectaSession } from '../adapters/onecta-session.ts';
import type { AircoMode, Command, Fan } from '../../shared/types.ts';
import type { TokenStore } from '../tokens.ts';
import type { CommandLog } from './log.ts';

/** How long a command stays valid. */
const VALID = 45_000;
/** Moments after sending at which WattF asks whether it worked. Daikin itself needs a while to hear from the device. */
const CHECKS = [10_000, 35_000, 90_000];
/** One command: a look before, the command itself, for an air conditioner sometimes in two steps, and the checks. */
const COST = 3 + CHECKS.length;
/** During the weekly heating against legionella the water gets this warm, and warmer than it is set to. */
const CLEANING = { from: 58, above: 3 };

export type Wish = { on: boolean; /** Air conditioner only: what it has to do once it is on. */ mode?: AircoMode } | { fan: Fan } | { /** Air conditioner only: whether it cleans the air. */ purify: boolean } | { target: number; /** Undoes what WattF itself changed, so it may be a temperature that nobody can choose here. */ back?: true };

/** What has to hold at the very moment of sending. Between looking and sending there is time, in which someone may change their mind. */
export interface Terms { /** Whether WattF may still send this. */ allowed?: () => boolean; /** The temperature that Daikin has to report. Another one means that someone chose it, and that stays. */ expected?: number }

interface Options { device: string; part: Part; gateway?: string; link: OnectaOptions; tokens: TokenStore; log: CommandLog; clock?: () => number; wait?: (ms: number) => Promise<void>; /** After every answer from Daikin that follows a command. */ looked?: () => Promise<void> }

/**
 * Operates one Daikin device through the Onecta cloud: an air conditioner on (heating, cooling or only blowing), off, its temperature, its fan and its air cleaning, and of the heating
 * and the boiler only the temperature. Nothing here can turn off the heating or the hot water. Kept apart from the
 * adapter, so that reading can never change anything.
 */
export class OnectaControl {
  private options: Options;
  private session: OnectaSession;
  private closed = false;
  /** Counts the commands, so that one whose place was taken stops looking whether it worked. */
  private turn = 0;
  /** Still on its way to Daikin. After that WattF only looks whether it worked. */
  private sending = false;
  /** One command at a time: a second one would make it unclear which of them Daikin confirms. */
  busy = false;
  /** Ends when it is known whether the last command worked. */
  settled: Promise<unknown> = Promise.resolve();
  private shown: Promise<unknown> = Promise.resolve();

  constructor(options: Options) {
    this.options = options;
    this.session = onectaSession(options.link, options.tokens);
  }

  /** Sends one command, once. Returns when it is sent or refused; whether it worked appears in the log later. null while another command runs. Only turning off an air conditioner does not wait for what Daikin makes of the command before it: nobody should be unable to stop it. */
  async set(wish: Wish, by: Command['by'], terms: Terms = {}): Promise<Command | null> {
    const over = this.busy;
    if (over && (this.sending || !('on' in wish) || wish.on)) return null;
    const turn = ++this.turn;
    this.busy = this.sending = true;
    try {
      const { command, check } = await this.send(wish, by, terms, over);
      await this.shown;
      if (!check) this.busy = false;
      else this.settled = this.confirm(command, wish, turn).catch((e: unknown) => complain('Nakijken bij Daikin lukt niet', e)).finally(() => { if (turn === this.turn) this.busy = false; });
      return command;
    } catch (e) {
      this.busy = false;
      throw e;
    } finally { this.sending = false; }
  }

  /** How many requests Daikin still allows today. */
  left() { return this.session.left(); }

  close() { this.closed = true; }

  private async send(wish: Wish, by: Command['by'], { allowed = () => true, expected }: Terms, over: boolean): Promise<{ command: Command; check: boolean }> {
    const { device, log, link } = this.options, at = this.now();
    let command: Command = { id: randomUUID(), device, action: 'on' in wish ? (wish.on ? 'on' : 'off') : 'set', ...('target' in wish && { value: wish.target }), ...('on' in wish && wish.mode && { mode: wish.mode }), ...('fan' in wish && { fan: wish.fan }), ...('purify' in wish && { purify: wish.purify }), start: at, by, at, expires: at + VALID, status: 'requested' };
    const update = (patch: Partial<Command>) => { command = { ...command, ...patch }; log.save(command); return { command, check: false }; };
    const refuse = (reason: string) => update({ status: 'failed', reason });
    update({});
    if (this.session.left() < COST) return refuse('Daikin laat vandaag bijna geen verzoeken meer toe. Gebruik de Onecta-app of de afstandsbediening');
    let target: Target | null;
    try { target = await this.look(); } catch { return refuse('Daikin antwoordt niet. Er is niets veranderd'); }
    // what Daikin just said may differ from what is on the screen. The command does not wait for that: every moment after looking counts
    this.shown = Promise.resolve(this.options.looked?.()).catch((e: unknown) => complain('Scherm bijwerken na Daikin lukt niet', e));
    const reason = this.obstacle(target, wish);
    if (reason || !target) return refuse(reason ?? 'Dit apparaat staat niet meer in je Onecta-app');
    const { set } = target;
    if (expected != null && set?.value !== expected) return update({ status: 'failed', kept: 'changed', reason: 'Iemand heeft de temperatuur veranderd. WattF heeft niets verstuurd' });
    // right after another command Daikin may still tell how it was before that one, so then it goes out anyway
    if (!over && reached(target, wish)) return update({ status: 'confirmed' });
    const path = `${link.base}/v1/gateway-devices/${encodeURIComponent(target.gateway)}/management-points/${encodeURIComponent(target.point)}/characteristics`;
    // first heating or cooling, while it is still off: if that goes wrong, it never starts doing the opposite
    const steps: { to: string; body: object }[] = 'target' in wish ? [{ to: 'temperatureControl', body: { value: wish.target, path: target.set!.path } }]
      : 'fan' in wish ? blow(target.fan!, wish.fan)
      : 'purify' in wish ? [{ to: 'streamerMode', body: { value: wish.purify ? 'on' : 'off' } }]
      : [...(turns(target, wish) ? [{ to: 'operationMode', body: { value: wish.mode } }] : []), ...(over || target.on?.value !== wish.on ? [{ to: 'onOffMode', body: { value: wish.on ? 'on' : 'off' } }] : [])];
    for (const [i, { to, body }] of steps.entries()) {
      const same = i ? ('on' in wish ? 'De airco staat nog uit' : 'De ventilator staat nu wel op een vaste stand') : 'Er is niets veranderd';
      let res: Response, token: string;
      try { token = await this.session.token(); } catch { return refuse(`Inloggen bij Daikin lukt niet. ${same}`); }
      if (this.now() > command.expires) return update({ status: 'expired', reason: `Het duurde te lang. ${same}` });
      // the last look before sending, so nothing may be waited for after this
      if (!allowed()) return update({ status: 'failed', kept: 'off', reason: `WattF mag dit niet meer bedienen. ${same}` });
      // from here on it may arrive, whatever happens
      update({ status: 'sent' });
      try {
        res = await fetch(`${path}/${to}`, { method: 'PATCH', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
      } catch {
        // no clear answer, so the command may have arrived: look, but do not send it again
        return { command, check: true };
      }
      this.session.noted(res);
      if (res.status === 429) return refuse(`Daikin laat nu geen verzoeken meer toe. ${same}`);
      if (res.status >= 400 && res.status < 500) return refuse(`Daikin weigert dit nu, status ${res.status}. ${same}`);
      // no telling whether this arrived, so it does not go on to the next step
      if (!res.ok) break;
    }
    return { command, check: true };
  }

  /** Why this cannot be done now, looking at what Daikin just said. */
  private obstacle(target: Target | null, wish: Wish): string | null {
    const { part } = this.options;
    if (!target) return null;
    if (!target.up) return part === 'airco' ? 'Deze airco is offline' : 'Daikin kan de warmtepomp niet bereiken';
    if ('on' in wish) {
      if (part !== 'airco') return 'WattF zet de verwarming en het warme water nooit aan of uit';
      if (!target.on?.settable) return 'Daikin laat aan- en uitzetten nu niet toe';
      if (!turns(target, wish)) return null;
      if (target.mode?.can.length && !target.mode.can.includes(wish.mode!)) return `Deze airco kan niet ${DOES[wish.mode!]}`;
      return target.mode?.settable ? null : 'Daikin laat een andere stand nu niet toe';
    }
    if ('fan' in wish || 'purify' in wish) {
      if (part !== 'airco') return 'Dit kan alleen bij een airco';
      if (!target.on?.value) return 'De airco staat uit';
      if ('fan' in wish) return target.fan?.can.includes(wish.fan) ? null : 'Deze ventilatorstand kan nu niet';
      if (!target.purifier) return 'Deze airco heeft geen luchtzuivering';
      return target.purifier.settable ? null : 'Daikin laat luchtzuivering nu niet wijzigen';
    }
    const { set, water } = target;
    if (!set) return part === 'airco' ? 'De airco staat uit, of deze stand heeft geen temperatuur' : 'Er is nu geen temperatuur in te stellen';
    const range = rangeOf(set, part);
    if (!range) return 'Daikin laat de temperatuur nu niet wijzigen';
    const steps = (wish.target - range.min) / range.step, fits = wish.back ? wish.target >= (set.minValue ?? range.min) && wish.target <= range.max : wish.target >= range.min && wish.target <= range.max && Math.abs(steps - Math.round(steps)) < 1e-6;
    if (!fits) return `Dit kan alleen van ${range.min} tot ${range.max} graden`;
    if (water != null && water >= CLEANING.from && water > set.value + CLEANING.above) return 'Het water is heter dan ingesteld. Misschien loopt de legionellacyclus. Probeer het later opnieuw';
    return null;
  }

  /** The device itself has to report the new state, through Daikin. */
  private async confirm(command: Command, wish: Wish, turn: number) {
    const { log } = this.options, sent = this.now();
    let last: Target | null = null;
    for (const moment of CHECKS) {
      await this.wait(Math.max(0, sent + moment - this.now()));
      if (this.closed || turn !== this.turn) return;
      try { last = await this.look(); } catch { continue; }
      if (turn !== this.turn) return;
      const done = !!last?.up && reached(last, wish);
      // first the new state, so that nobody sees a confirmed command with the old one
      await this.options.looked?.();
      if (turn !== this.turn) return;
      if (done) log.save({ ...command, status: 'confirmed' });
      if (done) return;
    }
    const now = !last ? 'Daikin antwoordt niet meer' : !last.up ? 'Daikin heeft geen verbinding meer met het apparaat' : 'on' in wish ? (last.on?.value === wish.on ? 'Daikin meldt nog steeds de vorige stand' : `Daikin meldt nog steeds ${last.on?.value ? 'aan' : 'uit'}`) : !('target' in wish) ? 'Daikin meldt nog steeds de vorige stand' : last.set ? `Daikin meldt nog steeds ${String(last.set.value).replace('.', ',')} graden` : 'Daikin meldt geen temperatuur meer';
    log.save({ ...command, status: 'failed', reason: `${now}. Kijk in de Onecta-app of het toch is aangekomen` });
  }

  /** What Daikin says about this device right now. */
  async look(): Promise<Target | null> { return targetIn(await this.session.fresh(), this.options.part, this.options.gateway); }
  private wait(ms: number): Promise<void> { return this.options.wait?.(ms) ?? new Promise((r) => { setTimeout(r, ms).unref(); }); }
  private now() { return (this.options.clock ?? Date.now)(); }
}

const DOES: Record<AircoMode, string> = { heating: 'verwarmen', cooling: 'koelen', fanOnly: 'ventileren' };
/** A level only counts once the fan does not choose for itself. */
const blow = ({ now, path }: NonNullable<Target['fan']>, to: Fan) => [
  ...(typeof to !== 'number' || typeof now !== 'number' ? [{ to: 'fanControl', body: { value: typeof to === 'number' ? 'fixed' : to, path: `${path}/currentMode` } }] : []),
  ...(typeof to === 'number' ? [{ to: 'fanControl', body: { value: to, path: `${path}/modes/fixed` } }] : [])
];
/** Whether it has to do something else than now, such as heating instead of cooling. */
const turns = (target: Target, wish: Wish) => 'on' in wish && wish.on && wish.mode != null && target.mode?.value !== wish.mode;
const reached = (target: Target, wish: Wish) => ('on' in wish ? target.on?.value === wish.on && !turns(target, wish) : 'fan' in wish ? target.fan?.now === wish.fan : 'purify' in wish ? target.purifier?.on === wish.purify : target.set?.value === wish.target);
