import { useEffect, useState } from 'react';
import { newYear } from '../../shared/newyear.ts';

/** Ticks through the last minute of the year and the first of the next, and is null all other time. `begin` is called once at the start. */
export function useNewYear(time: () => number | null, begin: () => void) {
  const [second, setSecond] = useState<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, busy = false;
    const tick = () => {
      const now = time(), on = now != null && newYear(now) != null;
      if (on && !busy) begin();
      busy = on;
      setSecond(on ? Math.floor(now / 1000) * 1000 : null);
      timer = setTimeout(tick, 1000 - ((now ?? 0) % 1000));
    };
    tick();
    return () => clearTimeout(timer);
  }, [time, begin]);
  return second == null ? null : newYear(second);
}
