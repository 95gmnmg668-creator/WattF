import { useCallback, useEffect, useRef, useState } from 'react';
import type { Settings, State } from '../../shared/types.ts';

const EVERY = 5000;

async function request(path: string, body?: unknown): Promise<State> {
  const res = await fetch(path, body === undefined ? { signal: AbortSignal.timeout(10_000) } : { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return res.json() as Promise<State>;
}

/** Keeps the state fresh. `lost` is true when WattF itself does not answer. */
export function useWattf() {
  const [state, setState] = useState<State | null>(null);
  const [lost, setLost] = useState(false);
  // an answer to an older question must not overwrite a newer one
  const turn = useRef(0);

  const run = useCallback(async (path: string, body?: unknown) => {
    const mine = ++turn.current;
    try {
      const next = await request(path, body);
      if (mine === turn.current) setState(next);
      setLost(false);
    } catch {
      setLost(true);
    }
  }, []);

  useEffect(() => {
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await run('/api/state');
      if (!stopped) timer = setTimeout(() => void loop(), EVERY);
    };
    void loop();
    return () => { stopped = true; clearTimeout(timer); };
  }, [run]);

  return {
    state, lost,
    change: (patch: Partial<Settings>) => void run('/api/settings', patch),
    example: (day: string | null, hour: number | null) => void run('/api/demo', { day, hour })
  };
}
