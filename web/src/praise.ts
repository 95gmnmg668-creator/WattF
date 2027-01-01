import { useCallback, useEffect, useState } from 'react';
import type { Chore } from '../../shared/points.ts';

/** Long enough to say who it was. */
export const SHOWN = 20_000;

const WORDS = ['Hoppa, lekker bezig', 'Lekker bezig', 'Netjes gedaan', 'Kijk, dat schiet op', 'Zo, dat is geregeld', 'Topper'];
const ABOUT: Record<Chore, string[]> = { bin: ['Die staat buiten', 'De vuilnisman is je dankbaar'], back: ['Die staat weer binnen', 'De stoep is weer vrij'], dishes: ['De kastjes zijn weer vol', 'Schone borden voor iedereen'] };

export interface Praise { chore: Chore; text: string; /** The day on which the bin is emptied. */ day?: string }

/** Remembers for a moment that someone just did a chore. Never the same words twice in a row. `stay`: someone is still busy with it. */
export function usePraise() {
  const [last, setLast] = useState<Praise | null>(null), [turn, setTurn] = useState(0);
  // also ends when WattF never answered, so that it cannot turn up hours later
  useEffect(() => {
    if (!turn) return;
    const over = setTimeout(() => setTurn(0), SHOWN);
    return () => clearTimeout(over);
  }, [turn]);
  const stay = useCallback(() => setTurn((n) => n + 1), []);
  const thank = useCallback((chore: Chore, day?: string) => {
    setLast((was) => { const words = [...WORDS, ...ABOUT[chore]].filter((w) => w !== was?.text); return { chore, day, text: words[Math.floor(Math.random() * words.length)]! }; });
    stay();
  }, [stay]);
  return { praised: turn ? last : null, thank, stay, end: useCallback(() => setTurn(0), []) };
}
