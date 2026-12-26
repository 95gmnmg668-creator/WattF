type Listener = (what: string, error: unknown) => void;
const listeners = new Set<Listener>();

/** Hears everything that goes wrong inside WattF, until the returned function is called. */
export function onComplaint(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** For what already shows in Terminal in its own way. */
export function tell(what: string, error?: unknown) { for (const listener of listeners) listener(what, error); }

/** Something went wrong and WattF goes on: one line in Terminal, and one in the logbook. */
export function complain(what: string, error?: unknown) {
  console.warn(error === undefined ? what : `${what}: ${error instanceof Error ? error.message : String(error)}`);
  tell(what, error);
}
