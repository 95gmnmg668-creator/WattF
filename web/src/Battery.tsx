import { useEffect, useState } from 'react';

/** What Fully Kiosk Browser offers the page, once "Enable JavaScript Interface" is on. Any other browser has none of it. */
interface Fully { getBatteryLevel(): number; isPlugged(): boolean }
interface Charge { level: number; plugged: boolean }

const LOOK_EVERY = 10_000, LOW = 20;

/** null when this screen cannot tell, so that nothing is shown instead of a wrong number. */
function read(): Charge | null {
  try {
    const fully = (window as { fully?: Fully }).fully;
    if (!fully) return null;
    const level = Math.round(Number(fully.getBatteryLevel()));
    return level >= 0 && level <= 100 ? { level, plugged: fully.isPlugged() === true } : null;
  } catch { return null; }
}

/** Asks instead of waiting for an event: Fully runs its events as text, and the page's own security policy refuses that. */
function useCharge(): Charge | null {
  const [charge, setCharge] = useState(read);
  useEffect(() => {
    const look = () => setCharge((old) => { const next = read(); return old?.level === next?.level && old?.plugged === next?.plugged ? old : next; });
    const timer = setInterval(look, LOOK_EVERY);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, []);
  return charge;
}

/** How full the tablet itself is. */
export function Battery() {
  const charge = useCharge();
  if (!charge) return null;
  const { level, plugged } = charge;
  return (
    <span className={level <= LOW && !plugged ? 'battery low' : 'battery'} role="img" aria-label={`Batterij van de tablet ${level}%${plugged ? ', aan de lader' : ''}`}>
      <svg viewBox="0 0 26 14" aria-hidden="true"><rect x="1" y="1" width="21" height="12" rx="3" /><path d="M24.5 5v4" /><rect className="full" x="3" y="3" width={(17 * level) / 100} height="8" rx="1.25" /></svg>
      {level}%
      {plugged && <svg className="bolt" viewBox="0 0 10 14" aria-hidden="true"><path d="M6 0L0 8h4l-1 6 7-8.5H5.5z" /></svg>}
    </span>
  );
}
