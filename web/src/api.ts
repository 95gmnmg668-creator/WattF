import { useCallback, useEffect, useRef, useState } from 'react';
import type { Settings, State } from '../../shared/types.ts';
import { request } from './source.ts';

const EVERY = 5000;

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
    // an app that comes back to the front shows the present at once
    const back = () => { if (document.visibilityState === 'visible') void run('/api/state'); };
    document.addEventListener('visibilitychange', back);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  }, [run]);

  return {
    state, lost,
    change: (patch: Partial<Settings>) => void run('/api/settings', patch),
    example: (day: string | null, hour: number | null) => void run('/api/demo', { day, hour }),
    refresh: () => void run('/api/state'),
    answer: (id: string, yes: boolean) => void run('/api/heating', { id, yes })
  };
}
