import { useCallback, useEffect, useState } from 'react';

const SHOWN = 6000;

/** Remembers for a moment that someone just emptied the dishwasher. */
export function usePraise(): [boolean, () => void] {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!turn) return;
    const over = setTimeout(() => setTurn(0), SHOWN);
    return () => clearTimeout(over);
  }, [turn]);
  return [turn > 0, useCallback(() => setTurn((n) => n + 1), [])];
}

export const praise = (who: string) => `Lekker bezig${who && `, ${who}`}.`;
