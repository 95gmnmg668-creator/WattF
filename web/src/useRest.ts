import { useCallback, useEffect, useState } from 'react';

const KEY = 'wattf-oled';
/** Each screen decides for itself: the tablet on the wall may be an OLED while a phone is hardly ever left on. */
const storage = {
  read: () => { try { return localStorage.getItem(KEY) === 'ja'; } catch { return false; } },
  write: (on: boolean) => { try { localStorage.setItem(KEY, on ? 'ja' : 'nee'); } catch { /* not kept */ } }
};

/** So long without a touch, and an OLED screen goes black. */
export const REST_AFTER = 5 * 60_000;
const TOUCHES = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const;

/** Every minute another place, spread evenly, so no pixel stays lit for long. In shares of the room that is left. */
export function restingPlace(now: number): { x: number; y: number } {
  const minute = Math.floor(now / 60_000);
  return { x: (minute * 0.7549) % 1, y: (minute * 0.5698) % 1 };
}

/** Whether this screen is protected against burning in, and whether it is black now. */
export function useRest() {
  const [guarded, setGuarded] = useState(storage.read), [resting, setResting] = useState(false), [woken, setWoken] = useState(0);
  const wake = useCallback(() => { setResting(false); setWoken((n) => n + 1); }, []);
  const guard = useCallback((on: boolean) => { storage.write(on); setGuarded(on); }, []);
  useEffect(() => {
    if (!guarded || resting) return;
    let timer: ReturnType<typeof setTimeout>;
    const again = () => { clearTimeout(timer); timer = setTimeout(() => setResting(true), REST_AFTER); };
    again();
    for (const touch of TOUCHES) window.addEventListener(touch, again, { passive: true });
    return () => { clearTimeout(timer); for (const touch of TOUCHES) window.removeEventListener(touch, again); };
  }, [guarded, resting, woken]);
  return { guarded, guard, resting, wake };
}
