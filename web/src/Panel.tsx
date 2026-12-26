import { useEffect, type ReactNode } from 'react';

const IDLE = 60_000;

/** Takes the place of the tip, beside the house and the costs. */
export function Panel({ name, title, close, children }: { name: string; title: string; close: () => void; children: ReactNode }) {
  // the screen on the wall goes back to the costs by itself
  useEffect(() => { const timer = setTimeout(close, IDLE); return () => clearTimeout(timer); }, [close]);
  return (
    <section className="advice ask panel" aria-label={name}>
      <header>{title}<button type="button" className="close" aria-label="Sluiten" onClick={close}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
      {children}
    </section>
  );
}
