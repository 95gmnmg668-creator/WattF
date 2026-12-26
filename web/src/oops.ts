import { Locked } from './access.ts';
import { oops } from './source.ts';

/** A screen that keeps failing does not have to say so more often. */
const MOST = 5;
/** The screen itself already shows that WattF does not answer. */
const NETWORK = /failed to fetch|load failed|networkerror|timed? ?out|abort/i;

/** Tells WattF about errors on this screen. Otherwise nobody would ever know about those of a tablet on the wall. */
export function listen() {
  const told = new Set<string>();
  const hear = (error: unknown) => {
    const text = error instanceof Error ? `${error.name}: ${error.message}\n${(error.stack ?? '').split('\n').filter((l) => /:\d+:\d+/.test(l)).slice(0, 4).join('\n')}` : String(error);
    if (error instanceof Locked || NETWORK.test(text.split('\n')[0]!) || told.has(text) || told.size >= MOST) return;
    told.add(text);
    void oops(text.slice(0, 4000));
  };
  // without `error` it is a notice of the browser, or something from outside WattF
  window.addEventListener('error', (e) => { if (e.error) hear(e.error); });
  window.addEventListener('unhandledrejection', (e) => hear(e.reason));
}
