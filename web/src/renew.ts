/** Nobody is busy with the screen when it has not been touched for this long. */
const QUIET = 60_000;

let mine: string | null = null, touched = Date.now();
for (const what of ['pointerdown', 'keydown', 'input']) addEventListener(what, () => { touched = Date.now(); }, { capture: true, passive: true });

/** Someone is typing, or is asked to confirm something. */
const busy = () => document.activeElement?.matches('input, textarea, select') || document.querySelector('.start[role]') != null;

/**
 * Loads the screen again when WattF runs a newer version than the one this page came with, so that a tablet on the wall
 * does not keep showing the old screen. Waits until nobody is busy with it.
 */
export function renew(version: string | null) {
  if (!version) return;
  mine ??= version;
  if (version !== mine && Date.now() - touched >= QUIET && !busy()) location.reload();
}
