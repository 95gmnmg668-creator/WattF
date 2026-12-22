import type { State } from '../../shared/types.ts';

/** Talks to the WattF server. The preview without a server uses preview/source.ts instead. */
export async function request(path: string, body?: unknown): Promise<State> {
  const res = await fetch(path, body === undefined ? { signal: AbortSignal.timeout(10_000) } : { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return res.json() as Promise<State>;
}

/** Only the preview lets you choose where the weather comes from. WattF itself uses the location in its settings file. */
export const places = { names: (): string[] => [], current: () => '', made: (): number | null => null, pick: (name: string) => { void name; } };
