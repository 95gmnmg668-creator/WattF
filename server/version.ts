import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Version } from '../shared/types.ts';
import { getJson } from './sources/http.ts';

const ROOT = join(import.meta.dirname, '..');
const LATEST = 'https://api.github.com/repos/95gmnmg668-creator/WattF/commits/main';
const EVERY = 60 * 60_000, AGAIN = 5 * 60_000;

interface Commit { sha: string; at: number }

/** "<commit> <date>". Anything else, such as a file that GitHub has not filled in, is no version. */
export function parseStamp(text: string): Commit | null {
  const [, sha, date] = /^([0-9a-f]{40}) (\S+)\s*$/.exec(text) ?? [], at = Date.parse(date ?? '');
  return sha && at ? { sha, at } : null;
}

/** GitHub fills in version.txt when it makes the zip (see .gitattributes). In a clone, git itself knows. */
export function ownVersion(root = ROOT): Commit | null {
  try {
    return parseStamp(readFileSync(join(root, 'server', 'version.txt'), 'utf8'))
      ?? (existsSync(join(root, '.git')) ? parseStamp(execFileSync('git', ['log', '-1', '--format=%H %cI'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) : null);
  } catch { return null; }
}

const answer = z.object({ sha: z.string(), commit: z.object({ committer: z.object({ date: z.string() }) }) });

export async function latestVersion(): Promise<Commit> {
  const { sha, commit } = answer.parse(await getJson(LATEST));
  return { sha, at: Date.parse(commit.committer.date) };
}

/** Which version this is, and whether GitHub has a newer one. Asks once an hour and sends nothing about the home. */
export class VersionWatch {
  private own: Commit | null;
  private latest: () => Promise<Commit>;
  private newest: boolean | null = null;
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  constructor(own = ownVersion(), latest = latestVersion) {
    this.own = own;
    this.latest = latest;
  }

  start() {
    if (!this.own) return;
    const turn = async () => {
      const answered = await this.look();
      if (!this.stopped) this.timer = setTimeout(() => void turn(), answered ? EVERY : AGAIN);
    };
    void turn();
  }

  stop() { this.stopped = true; clearTimeout(this.timer); }

  /** false when GitHub did not answer. */
  async look(): Promise<boolean> {
    if (!this.own) return false;
    try {
      const { sha, at } = await this.latest();
      this.newest = sha === this.own.sha || at <= this.own.at;
      return true;
    } catch {
      // a newer version stays newer, but being the newest cannot be promised without an answer
      if (this.newest) this.newest = null;
      return false;
    }
  }

  get current(): Version | null { return this.own && { at: this.own.at, newest: this.newest }; }
}
