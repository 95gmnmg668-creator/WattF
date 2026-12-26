import { join } from 'node:path';
import type { Command } from '../../shared/types.ts';
import { readJson, writeSafely } from '../tokens.ts';

const KEEP = 200;

/** Everything WattF asked a device to do, in data/commands.json. */
export class CommandLog {
  private commands: Command[];
  private path: string | null;
  /** Called when it is known how a command ended. */
  ended: (command: Command) => void = () => {};

  /** Without a directory nothing is kept. */
  constructor(dir: string | null) {
    this.path = dir && join(dir, 'commands.json');
    const saved = this.path ? readJson(this.path) : undefined;
    this.commands = Array.isArray(saved) ? (saved as Command[]) : [];
  }

  /**
   * Adds a command, or replaces it when its status has changed. Throws when it cannot be written: a command that
   * leaves no trace is not sent.
   */
  save(command: Command) {
    const others = this.commands.filter((c) => c.id !== command.id);
    this.commands = [...others, command].slice(-KEEP);
    if (this.path) writeSafely(this.path, JSON.stringify(this.commands, null, 2));
    if (command.status !== 'requested' && command.status !== 'sent') this.ended(command);
  }

  /** What went wrong since then, for each lamp or group that was not asked anything after it. */
  failed(device: string, since: number): Command[] {
    const latest = new Map(this.commands.filter((c) => c.device === device && c.at >= since).map((c) => [c.part, c]));
    return [...latest.values()].filter((c) => c.status === 'failed' || c.status === 'expired');
  }

  find(id: string): Command | null { return this.commands.find((c) => c.id === id) ?? null; }

  /** The lamps that were last turned off as this group. */
  lamps(device: string, part: string): string[] { return this.commands.findLast((c) => c.device === device && c.part === part && c.action === 'off' && c.lamps?.length)?.lamps ?? []; }

  last(device: string): Command | null { return this.commands.findLast((c) => c.device === device) ?? null; }
}
