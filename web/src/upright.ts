import { useSyncExternalStore } from 'react';

const upright = matchMedia('(max-aspect-ratio: 1/1)');
const onTurn = (changed: () => void) => { upright.addEventListener('change', changed); return () => upright.removeEventListener('change', changed); };

/** A phone, or a tablet on its side: there the screen is narrow. The same rule as in the styles. */
export const useUpright = () => useSyncExternalStore(onTurn, () => upright.matches);
