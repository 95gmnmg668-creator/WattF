import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { tell } from './complain.ts';

export interface Token { access: string; refresh: string; expires: number }
export interface TokenStore { get(id: string): Token | undefined; set(id: string, token: Token): void }

/** Writes a file in one step, so a power cut never leaves half a file behind. */
export function writeSafely(path: string, text: string, mode = 0o600) {
  mkdirSync(dirname(path), { recursive: true });
  const file = openSync(`${path}.tmp`, 'w', mode);
  try { writeFileSync(file, text); fsyncSync(file); } finally { closeSync(file); }
  renameSync(`${path}.tmp`, path);
}

/** undefined when the file is missing. A damaged file is set aside, so that WattF still starts and nothing is thrown away. */
export function readJson(path: string): unknown {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw e;
  }
  try {
    return JSON.parse(text);
  } catch {
    renameSync(path, `${path}.kapot`);
    console.warn(`${path} is beschadigd en staat nu in ${path}.kapot`);
    tell(`${basename(path)} is beschadigd en opzijgezet`);
    return undefined;
  }
}

export function fileTokens(path: string): TokenStore {
  // read every time: connecting a device happens in another process
  const all = () => (readJson(path) ?? {}) as Record<string, Token>;
  return { get: (id) => all()[id], set: (id, token) => writeSafely(path, JSON.stringify({ ...all(), [id]: token }, null, 2)) };
}

export function memoryTokens(all: Record<string, Token> = {}): TokenStore {
  return { get: (id) => all[id], set(id, token) { all[id] = token; } };
}
