import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const move = readFileSync(join(root, 'pi/move.sh'), 'utf8'), backup = readFileSync(join(root, 'server/backup.ts'), 'utf8');

// an empty repository, so the outcome does not depend on what is on this computer
const repo = mkdtempSync(join(tmpdir(), 'wattf-ignored-'));
execFileSync('git', ['init', '-q', repo]);
copyFileSync(join(root, '.gitignore'), join(repo, '.gitignore'));
const ignored = (path: string) => spawnSync('git', ['-c', 'core.excludesFile=', 'check-ignore', '-q', path], { cwd: repo }).status === 0;

it('keeps the data folder out of Git, also under another name', () => {
  const moved = /mv "\$data" "\$data(-[a-z]+)"/.exec(move)![1];
  for (const name of ['data', `data${moved}`, 'data 2', 'data copy', 'data kopie']) expect(ignored(`${name}/meter/meter.json`), name).toBe(true);
  expect(ignored('data.zip')).toBe(true);
});

it('keeps backups out of Git, also when unpacked or downloaded twice', () => {
  const name = /filename="([a-z-]+)\$\{/.exec(backup)![1];
  for (const file of ['2026-01-01.tar.gz', '2026-01-01 (1).tar.gz', '2026-01-01.tar', '2026-01-01/meter/meter.json']) expect(ignored(name + file), file).toBe(true);
  expect(ignored('before-20260101-000000.tar.gz')).toBe(true);
});

it('still keeps the code itself in Git', () => {
  for (const file of ['server/readings.ts', 'docs/raspberry-pi.md', 'pi/move.sh', 'config.example.json']) expect(ignored(file), file).toBe(false);
});
