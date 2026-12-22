import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export interface Token { access: string; refresh: string; expires: number }
export interface TokenStore { get(id: string): Token | undefined; set(id: string, token: Token): void }

/** Writes a file in one step, so a power cut never leaves half a file behind. */
export function writeSafely(path: string, text: string, mode = 0o600) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, text, { mode });
  renameSync(`${path}.tmp`, path);
}

export function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw e;
  }
}

export function fileTokens(path: string): TokenStore {
  const all = (readJson(path) ?? {}) as Record<string, Token>;
  return { get: (id) => all[id], set(id, token) { all[id] = token; writeSafely(path, JSON.stringify(all, null, 2)); } };
}

export function memoryTokens(all: Record<string, Token> = {}): TokenStore {
  return { get: (id) => all[id], set(id, token) { all[id] = token; } };
}
