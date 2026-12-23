import { createHash, randomBytes, randomInt } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import { readJson, writeSafely } from './tokens.ts';

const file = z.object({ devices: z.array(z.object({ hash: z.string(), added: z.number() })) });
/** Wrong codes before every next try has to wait. */
const FREE_TRIES = 5;
const WAIT = 60_000;
/** Browsers keep a cookie for 400 days at most. Every visit starts the count again. */
const KEEP = 400 * 24 * 3600;

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Lets a phone or tablet in after someone has typed the code there once. The code is on the computer that runs WattF
 * and changes at every start. In data/ there is only a fingerprint of each key, so that file opens nothing.
 */
export class Access {
  readonly code = String(randomInt(1_000_000)).padStart(6, '0');
  private devices: z.infer<typeof file>['devices'];
  private path: string;
  private wrong = 0;
  private closedUntil = 0;

  constructor(dir: string) {
    this.path = join(dir, 'access.json');
    const saved = file.safeParse(readJson(this.path));
    this.devices = saved.success ? saved.data.devices : [];
  }

  /** The key for a new device, 'wrong' for another code, or 'wait' after too many wrong ones, whoever typed them. */
  enter(code: string, now = Date.now()): { key: string } | 'wrong' | 'wait' {
    if (now < this.closedUntil) return 'wait';
    if (code !== this.code) {
      if (++this.wrong >= FREE_TRIES) this.closedUntil = now + WAIT;
      return 'wrong';
    }
    const key = randomBytes(32).toString('base64url'), devices = [...this.devices, { hash: hashOf(key), added: now }];
    writeSafely(this.path, JSON.stringify({ devices }));
    this.devices = devices;
    this.wrong = 0;
    return { key };
  }

  knows(key: string | undefined): key is string {
    if (!key) return false;
    const hash = hashOf(key);
    return this.devices.some((d) => d.hash === hash);
  }
}

export const keyFrom = (cookies: string | undefined) => /(?:^|;\s*)wattf=([\w-]+)/.exec(cookies ?? '')?.[1];
export const cookieFor = (key: string) => `wattf=${key}; Path=/; Max-Age=${KEEP}; HttpOnly; SameSite=Strict`;
