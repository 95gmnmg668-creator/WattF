/** WattF does not know this device yet. */
export class Locked extends Error {}

/** Sends the code. When it is right the browser keeps the key by itself. */
export async function enter(code: string): Promise<'ok' | 'wrong' | 'wait'> {
  const res = await fetch('/api/enter', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }), signal: AbortSignal.timeout(10_000) });
  if (res.ok) return 'ok';
  if (res.status === 403) return 'wrong';
  if (res.status === 429) return 'wait';
  throw new Error(`status ${res.status}`);
}
