import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { baseUrl, localJson, localRequest, type LocalRequest } from '../adapters/http.ts';
import { readLighting, type Lighting } from '../adapters/hue.ts';
import type { Command, Lamp } from '../../shared/types.ts';
import type { CommandLog } from './log.ts';

const outcome = z.object({ errors: z.array(z.object({ description: z.string() })).default([]) });

/** How long a command stays valid. */
const VALID = 10_000;
/** After this long someone at the screen hears that it did not work. */
const PATIENCE = 5000;
/** A bridge at home answers within a fraction of a second. */
const ANSWER = 1500;
/** Pauses between the questions whether it worked. */
const CHECKS = [300, 1000, 3000];
/** Philips asks for at most ten commands a second to lamps. */
const BETWEEN = 100;

interface Ask { id: string; on: boolean; by: Command['by']; /** Exactly these lamps, instead of the one or the group that `id` names. */ only?: string[] }

/** Switches lamps through a Hue bridge. Kept apart from the adapter, so that reading can never change anything. */
export class HueLamps {
  private options: { host: string; key: string; log: CommandLog; device?: string; clock?: () => number; wait?: (ms: number) => Promise<void> };
  private queue: Promise<unknown> = Promise.resolve();

  constructor(options: HueLamps['options']) { this.options = options; }

  read(): Promise<Lighting> { return readLighting((resource) => localJson(this.url(resource), this.request())); }

  /** Turns one lamp, zone or room on or off, once, and asks the bridge whether it worked. Several taps wait for each other. */
  set(id: string, on: boolean, by: Command['by']): Promise<Command> { return this.next({ id, on, by }); }

  /** Turns off those of these lamps that are on, as one command with a name of its own, and remembers which they were. */
  off(lamps: string[], id: string, by: Command['by']): Promise<Command> { return this.next({ id, on: false, by, only: lamps }); }

  /** Turns on those of these lamps that the last `off` with this name turned off, or all of them when none was. */
  back(lamps: string[], id: string, by: Command['by']): Promise<Command> {
    const before = this.options.log.lamps(this.options.device ?? 'lights', id).filter((l) => lamps.includes(l));
    return this.next({ id, on: true, by, only: before.length ? before : lamps });
  }

  private next(ask: Ask): Promise<Command> {
    const asked = this.now(), result = this.queue.then(() => this.send(ask, asked));
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async send({ id, on, by, only }: Ask, asked: number): Promise<Command> {
    const { log, device = 'lights' } = this.options, begun = this.now();
    let command: Command = { id: randomUUID(), device, part: id, action: on ? 'on' : 'off', start: asked, by, at: asked, expires: asked + VALID, status: 'requested' };
    const update = (patch: Partial<Command>) => { command = { ...command, ...patch }; log.save(command); return command; };
    update({});
    let aim: Lamp[], paths: string[];
    try {
      const { lamps, groups } = await this.read(), group = only ? null : groups.find((g) => g.id === id), several = !!(group ?? only);
      const wanted = lamps.filter((l) => only?.includes(l.id) ?? group?.lamps.includes(l.id) ?? l.id === id);
      aim = wanted.filter((l) => l.reachable && (!only || l.on !== on));
      if (only && wanted.some((l) => l.reachable) && !aim.length) return update({ status: 'confirmed' });
      if (only && aim.length) command.lamps = aim.map((l) => l.id);
      if (!wanted.length) return update({ status: 'failed', reason: 'Deze lamp bestaat niet meer, of het is een stekker' });
      if (!aim.length) return update({ status: 'failed', reason: `De bridge kan ${several ? 'deze lampen' : 'deze lamp'} niet bereiken. Staat de schakelaar aan?` });
      if (this.now() > command.expires) return update({ status: 'expired', reason: 'Het duurde te lang' });
      paths = group?.together ? [`grouped_light/${encodeURIComponent(group.together)}`] : aim.filter((l) => l.on !== on || !several).map((l) => `light/${encodeURIComponent(l.id)}`);
    } catch {
      return update({ status: 'failed', reason: 'De bridge antwoordt niet' });
    }
    for (const [i, path] of paths.entries()) {
      if (i) await this.wait(BETWEEN);
      try {
        const { status, text } = await localRequest(this.url(path), this.request({ method: 'PUT', body: { on: { on } } }));
        if (status === 401 || status === 403) return update({ status: 'failed', reason: 'De bridge kent WattF niet meer. Koppel opnieuw' });
        const problems = outcome.parse(JSON.parse(text)).errors;
        if (status > 299 || problems.length) return update({ status: 'failed', reason: `De bridge meldt: ${problems[0]?.description ?? `status ${status}`}` });
        update({ status: 'sent' });
      } catch {
        // no clear answer, so the command may have arrived: look, but do not send it again
        break;
      }
    }
    for (const pause of CHECKS) {
      if (this.now() - begun > PATIENCE) break;
      await this.wait(pause);
      const now = (await this.read().catch(() => null))?.lamps;
      if (now && aim.every((l) => now.find((n) => n.id === l.id)?.on === on)) return update({ status: 'confirmed' });
    }
    return update({ status: 'failed', reason: `De bridge meldt niet dat ${aim.length > 1 ? 'alle lampen' : 'de lamp'} ${on ? 'aan' : 'uit'} ${aim.length > 1 ? 'zijn' : 'is'}` });
  }

  private wait(ms: number): Promise<void> { return this.options.wait?.(ms) ?? new Promise((r) => setTimeout(r, ms)); }
  private now() { return (this.options.clock ?? Date.now)(); }
  private url(resource: string) { return `${baseUrl(this.options.host, 'https')}/clip/v2/resource/${resource}`; }
  private request(more: LocalRequest = {}): LocalRequest { return { timeout: ANSWER, ...more, headers: { 'hue-application-key': this.options.key } }; }
}
