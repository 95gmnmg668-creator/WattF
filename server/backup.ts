import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { localDate } from '../shared/time.ts';
import { readJson, writeSafely } from './tokens.ts';

/** What cannot be made again. Logins, keys, admitted devices and the calendar stay out: a copy on a phone must not open anything. */
const KEEP = ['settings.json', 'savings.json', 'finish.json', 'kliko.json', 'taken.json', 'punten.json', 'eigen.json', 'history', 'readings', 'usage', 'months.json', 'recognise', 'logboek'];
const file = z.object({ at: z.number() });

/** A copy of the readings and settings, to keep on another device. pi/install.sh puts it back. */
export class Backup {
  /** When someone last fetched one. */
  at: number | null;
  private dir: string;
  private meter: object;

  /** `meter`: the part of meter.json without logins. */
  constructor(dir: string, meter: { host: string }) {
    this.dir = dir;
    this.meter = meter;
    const saved = file.safeParse(readJson(join(dir, 'backup.json')));
    this.at = saved.success ? saved.data.at : null;
  }

  /** Resolves once the copy is sent, or rejects when it did not work out. */
  async send(res: ServerResponse, now = Date.now()): Promise<void> {
    const stage = mkdtempSync(join(tmpdir(), 'wattf-backup-'));
    try {
      mkdirSync(join(stage, 'meter'));
      writeFileSync(join(stage, 'meter', 'meter.json'), JSON.stringify(this.meter), { mode: 0o600 });
      for (const name of KEEP) if (existsSync(join(this.dir, name))) symlinkSync(resolve(this.dir, name), join(stage, 'meter', name));
      // macOS and Linux both have tar. -h: the files themselves, not the links to them
      const tar = spawn('tar', ['-chzf', '-', '-C', stage, 'meter'], { stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, COPYFILE_DISABLE: '1' } });
      const ended = new Promise<number | null>((resolve, reject) => tar.on('error', reject).on('close', resolve));
      res.writeHead(200, { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="wattf-reservekopie-${localDate(now)}.tar.gz"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      tar.stdout.pipe(res, { end: false });
      res.on('close', () => tar.kill());
      const code = await ended;
      // 1: a reading was added in the meantime, the copy itself is whole
      if (code !== 0 && code !== 1) throw new Error(`reservekopie maken lukt niet (${code})`);
      await new Promise<void>((done) => res.end(done));
      this.at = now;
      writeSafely(join(this.dir, 'backup.json'), JSON.stringify({ at: now }));
    } catch (e) {
      // half a file must not look like a whole one
      res.destroy();
      throw e;
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  }
}
