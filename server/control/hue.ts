import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { baseUrl, localJson, localRequest, type LocalRequest } from '../adapters/http.ts';
import type { Command } from '../../shared/types.ts';
import type { CommandLog } from './log.ts';

const reference = z.object({ rid: z.string() });
const lights = z.object({ data: z.array(z.object({ id: z.string(), owner: reference, metadata: z.object({ name: z.string() }), on: z.object({ on: z.boolean() }) })) });
const links = z.object({ data: z.array(z.object({ owner: reference, status: z.string() })) });
const outcome = z.object({ errors: z.array(z.object({ description: z.string() })).default([]) });

/** How long a command stays valid. */
const VALID = 10_000;
/** Pauses between the questions whether it worked. */
const CHECKS = [300, 1000, 3000];

export interface Lamp { id: string; name: string; on: boolean; /** false when the bridge has lost it, for example because its wall switch is off. */ reachable: boolean }

/** Switches lamps through a Hue bridge. Kept apart from the adapter, so that reading can never change anything. */
export class HueLamps {
  private options: { host: string; key: string; log: CommandLog; device?: string; clock?: () => number; wait?: (ms: number) => Promise<void> };

  constructor(options: HueLamps['options']) { this.options = options; }

  async list(): Promise<Lamp[]> {
    // one after the other: a bridge refuses more than three questions at once
    const all = lights.parse(await this.get('light')).data, radio = links.parse(await this.get('zigbee_connectivity')).data;
    return all.map((l) => ({ id: l.id, name: l.metadata.name, on: l.on.on, reachable: (radio.find((r) => r.owner.rid === l.owner.rid)?.status ?? 'connected') === 'connected' }));
  }

  /** Turns exactly one lamp on or off, once, and asks the bridge whether it worked. */
  async set(id: string, on: boolean, by: Command['by']): Promise<Command> {
    const { log, device = 'lights', clock = Date.now } = this.options, now = clock();
    let command: Command = { id: randomUUID(), device, part: id, action: on ? 'on' : 'off', start: now, by, at: now, expires: now + VALID, status: 'requested' };
    const update = (patch: Partial<Command>) => { command = { ...command, ...patch }; log.save(command); return command; };
    update({});
    try {
      const lamp = await this.find(id);
      if (!lamp) return update({ status: 'failed', reason: 'Deze lamp bestaat niet meer' });
      if (!lamp.reachable) return update({ status: 'failed', reason: 'De bridge kan deze lamp niet bereiken. Staat de schakelaar aan?' });
      if (clock() > command.expires) return update({ status: 'expired', reason: 'Het duurde te lang' });
    } catch {
      return update({ status: 'failed', reason: 'De bridge antwoordt niet' });
    }
    try {
      const { status, text } = await localRequest(this.url(`light/${encodeURIComponent(id)}`), this.request({ method: 'PUT', body: { on: { on } } }));
      if (status === 401 || status === 403) return update({ status: 'failed', reason: 'De bridge kent WattF niet meer. Koppel opnieuw' });
      const problems = outcome.parse(JSON.parse(text)).errors;
      if (status > 299 || problems.length) return update({ status: 'failed', reason: `De bridge meldt: ${problems[0]?.description ?? `status ${status}`}` });
      update({ status: 'sent' });
    } catch {
      // no clear answer, so the command may have arrived: look, but do not send it again
    }
    for (const pause of CHECKS) {
      await (this.options.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms))))(pause);
      if ((await this.find(id).catch(() => undefined))?.on === on) return update({ status: 'confirmed' });
    }
    return update({ status: 'failed', reason: `De bridge meldt niet dat de lamp ${on ? 'aan' : 'uit'} is` });
  }

  private async find(id: string) { return (await this.list()).find((l) => l.id === id); }
  private url(resource: string) { return `${baseUrl(this.options.host, 'https')}/clip/v2/resource/${resource}`; }
  private request(more: LocalRequest = {}): LocalRequest { return { ...more, headers: { 'hue-application-key': this.options.key } }; }
  private get(resource: string) { return localJson(this.url(resource), this.request()); }
}
