import { Locked } from './access.ts';
import type { State } from '../../shared/types.ts';
import type { Previous, Reply } from '../../shared/voice/answer.ts';

/** Talks to the WattF server. The preview without a server uses preview/source.ts instead. */
export async function request(path: string, body?: unknown): Promise<State> {
  const res = await fetch(path, body === undefined ? { signal: AbortSignal.timeout(10_000) } : { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  if (res.status === 401) throw new Locked();
  if (!res.ok) throw new Error(`status ${res.status}`);
  return res.json() as Promise<State>;
}

/** Asks WattF something in ordinary words. */
export async function ask(text: string, previous: Previous): Promise<Reply> {
  const res = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, previous }), signal: AbortSignal.timeout(10_000) });
  if (res.status === 401) throw new Locked();
  if (!res.ok) throw new Error(`status ${res.status}`);
  return res.json() as Promise<Reply>;
}

/** The preview chooses from the weather it carries along. WattF itself fetches the weather of the town in its settings. */
export const places = { names: (): string[] => [], current: () => '', made: (): number | null => null, pick: (name: string) => { void name; } };
