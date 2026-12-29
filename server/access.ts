import { createHash, randomBytes, randomInt } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import { readJson, writeSafely } from './tokens.ts';

const file = z.object({ devices: z.array(z.object({
  hash: z.string(), added: z.number(),
  /** When it last asked for something, to the hour. */
  seen: z.number().optional(),
  /** When WattF began to keep track, for a device from before it did. */
  from: z.number().optional(),
  name: z.string().optional()
})) });
type Device = z.infer<typeof file>['devices'][number];
/** Wrong codes before every next try has to wait. */
const FREE_TRIES = 5;
const WAIT = 60_000;
/** Browsers keep a cookie for 400 days at most. Every visit starts the count again. */
const KEEP = 400 * 24 * 3600;
/** A device that nobody uses for this long has to enter the code again. */
export const UNUSED = 90 * 24 * 3600_000;
const HOUR = 3600_000;

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
/** Enough of the fingerprint to point one out. */
const idOf = (d: Device) => d.hash.slice(0, 16);
const newCode = () => String(randomInt(1_000_000)).padStart(6, '0');

/** What kind of device it is, as far as its browser tells. An iPad says that it is a Mac. */
export function kindOf(browser = ''): string {
  if (/iPhone/.test(browser)) return 'iPhone';
  if (/iPad/.test(browser)) return 'iPad';
  if (/Android/.test(browser)) return /Mobile/.test(browser) ? 'Android-telefoon' : 'Android-tablet';
  if (/Macintosh/.test(browser)) return 'Mac of iPad';
  if (/Windows/.test(browser)) return 'Windows-computer';
  return 'Toestel';
}

/**
 * Lets a phone or tablet in after someone has typed the code there once. The code is on the computer that runs WattF
 * and changes at every start and whenever a device is removed. In data/ there is only a fingerprint of each key, so that file opens nothing.
 */
export class Access {
  code = newCode();
  /** Called when the code changes while WattF runs. */
  renewed?: (code: string) => void;
  private devices: Device[];
  private path: string;
  private wrong = 0;
  private closedUntil = 0;

  constructor(dir: string, now = Date.now()) {
    this.path = join(dir, 'access.json');
    const saved = file.safeParse(readJson(this.path));
    this.devices = saved.success ? saved.data.devices : [];
    if (this.devices.some((d) => !d.seen && !d.from)) this.save(this.devices.map((d) => (d.seen || d.from ? d : { ...d, from: now })));
  }

  /** The key for a new device, 'wrong' for another code, or 'wait' after too many wrong ones, whoever typed them. */
  enter(code: string, now = Date.now(), browser?: string): { key: string } | 'wrong' | 'wait' {
    if (now < this.closedUntil) return 'wait';
    if (code !== this.code) {
      if (++this.wrong >= FREE_TRIES) this.closedUntil = now + WAIT;
      return 'wrong';
    }
    const key = randomBytes(32).toString('base64url');
    this.save([...this.devices.filter((d) => !this.expired(d, now)), { hash: hashOf(key), added: now, seen: now, name: kindOf(browser) }]);
    this.wrong = 0;
    return { key };
  }

  knows(key: string | undefined, now = Date.now(), browser?: string): key is string {
    const device = this.find(key);
    if (!device || this.expired(device, now)) return false;
    // not at every question: a memory card wears out by writing
    if (!device.name || now - (device.seen ?? 0) >= HOUR) this.save(this.devices.map((d) => (d === device ? { ...d, seen: now, name: d.name ?? kindOf(browser) } : d)));
    return true;
  }

  /** The devices that may come in, the latest first. `key` is the one of whoever asks. */
  list(key?: string, now = Date.now()) {
    const own = this.find(key);
    return this.devices.filter((d) => !this.expired(d, now)).map((d) => ({ id: idOf(d), name: d.name ?? 'Toestel', added: d.added, seen: d.seen ?? null, own: d === own })).reverse();
  }

  /** From now on this device has to enter the code, and a new one: it could have read the old one. */
  remove(id: string): boolean {
    const rest = this.devices.filter((d) => idOf(d) !== id);
    if (rest.length === this.devices.length) return false;
    this.save(rest);
    this.code = newCode();
    this.renewed?.(this.code);
    return true;
  }

  private find(key: string | undefined) {
    const hash = key && hashOf(key);
    return this.devices.find((d) => d.hash === hash);
  }
  private expired(d: Device, now: number) { return now - (d.seen ?? d.from ?? d.added) > UNUSED; }
  private save(devices: Device[]) {
    writeSafely(this.path, JSON.stringify({ devices }));
    this.devices = devices;
  }
}

export const keyFrom = (cookies: string | undefined) => /(?:^|;\s*)wattf=([\w-]+)/.exec(cookies ?? '')?.[1];
export const cookieFor = (key: string) => `wattf=${key}; Path=/; Max-Age=${KEEP}; HttpOnly; SameSite=Strict`;
