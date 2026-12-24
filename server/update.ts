import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { Update } from '../shared/types.ts';
import { writeSafely } from './tokens.ts';

/** Building on a Raspberry Pi takes minutes. After this long something went wrong that nobody could write down. */
const LONGEST = 30 * 60_000;
const status = z.object({ phase: z.enum(['busy', 'done', 'failed']), sha: z.string(), at: z.number(), problem: z.string() });

/**
 * Asks for a new version on a computer that can install one, see pi/update.sh. WattF itself may not change its own
 * files: it only writes down which version someone approved, and reads how it went.
 */
export class Updater {
  private request: string;
  private answer: string;
  private asked: { sha: string; at: number } | null = null;

  constructor(request: string, answer: string) {
    this.request = request;
    this.answer = answer;
  }

  ask(sha: string, now = Date.now()) {
    writeSafely(this.request, sha);
    this.asked = { sha, at: now };
  }

  /** How it stands with `sha`, the newest version. An older attempt with another version no longer matters. */
  state(sha: string | null, now = Date.now()): Update {
    const said = this.read(), { asked } = this;
    // a second is all the installer writes down
    const last = asked && (!said || said.at < asked.at - 1000) ? { phase: 'busy' as const, problem: '', ...asked } : said;
    if (last?.phase === 'busy') return now - last.at < LONGEST ? { phase: 'busy', problem: '' } : { phase: 'failed', problem: 'Het duurde te lang.' };
    return last?.phase === 'failed' && last.sha === sha ? { phase: 'failed', problem: last.problem } : { phase: 'ready', problem: '' };
  }

  private read() {
    try { return status.parse(JSON.parse(readFileSync(this.answer, 'utf8'))); } catch { return null; }
  }
}
