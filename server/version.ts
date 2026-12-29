import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Version } from '../shared/types.ts';
import { getJson } from './sources/http.ts';
import type { Updater } from './update.ts';

const ROOT = join(import.meta.dirname, '..');
const LATEST = 'https://api.github.com/repos/95gmnmg668-creator/WattF/commits/main';
const EVERY = 60 * 60_000, AGAIN = 5 * 60_000, SOON = 2 * 60_000;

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

/** Which version this is, and whether GitHub has a newer one. Asks once an hour, and when someone opens the settings. It sends nothing about the home. */
export class VersionWatch {
  private own: Commit | null;
  private latest: () => Promise<Commit>;
  private newest: boolean | null = null;
  private found: Commit | null = null;
  private looked = -Infinity;
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;

  /** Only on a computer that can install a new version. */
  private updater: Updater | null;

  constructor(own = ownVersion(), latest = latestVersion, updater: Updater | null = null) {
    this.own = own;
    this.latest = latest;
    this.updater = updater;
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
  async look(now = Date.now()): Promise<boolean> {
    if (!this.own) return false;
    this.looked = now;
    try {
      const { sha, at } = await this.latest();
      this.newest = sha === this.own.sha || at <= this.own.at;
      this.found = this.newest ? null : { sha, at };
      return true;
    } catch {
      // a newer version stays newer, but being the newest cannot be promised without an answer
      if (this.newest) this.newest = null;
      return false;
    }
  }

  /** Someone opened the settings. GitHub answers 60 questions an hour, so not at every tap. */
  async lookSoon(now = Date.now()) { if (now - this.looked >= SOON) await this.look(now); }

  /**
   * Installs the version that someone saw on the screen and approved, made at `at`. Looks again first: that version may
   * no longer be the newest, and nobody approved another one. A string says why nothing happens.
   */
  async approve(at: number): Promise<string | null> {
    if (!this.updater) return 'Bijwerken vanaf het scherm kan op deze computer niet.';
    if (!await this.look()) return 'GitHub antwoordt niet. Probeer het later nog eens.';
    if (!this.found) return 'Dit is al de nieuwste versie.';
    if (this.found.at !== at) return 'Er is intussen een nieuwere versie. Tik nog een keer.';
    if (this.updater.state(this.found.sha).phase === 'busy') return 'WattF wordt al bijgewerkt.';
    this.updater.ask(this.found.sha);
    return null;
  }

  get current(): Version | null { return this.own && { at: this.own.at, newest: this.newest, next: this.found?.at ?? null, update: this.updater?.state(this.found?.sha ?? null) ?? null }; }
}
