import { expect, it } from 'vitest';
import { Engine } from '../server/engine.ts';
import { Savings } from '../server/savings.ts';
import { SettingsStore } from '../server/settings.ts';
import { HOUR } from '../shared/time.ts';
import type { Device } from '../shared/types.ts';

type Guess = { since: number; likely: boolean; busy: boolean; ends: number | null } | null;
const start = Date.UTC(2027, 5, 15, 8);
const engine = () => {
  const e = new Engine({ demo: false, settings: new SettingsStore(null), history: null, savings: new Savings(null, 0), sources: { market: () => Promise.reject(new Error('geen')), weather: async () => [] } });
  return e as unknown as { wash(now: number, devices: Device[]): { end: number; sure: boolean } | null };
};
const known = (guess: Guess) => [{ id: 'washer', kind: 'washer', availability: 'unlinked', report: {}, recognise: { guess } }] as unknown as Device[];
const live = (activity: string) => [{ id: 'washer', kind: 'washer', availability: 'live', report: { activity } }] as unknown as Device[];
const after = (hours: number) => start + hours * HOUR;

it('remembers a recognised wash until three hours after it was done', () => {
  const e = engine(), guess = { since: start, likely: true, busy: true, ends: after(1.5) };
  expect(e.wash(after(0.5), known(guess))).toMatchObject({ end: after(1.5), sure: false });
  // the guess is gone by then
  expect(e.wash(after(4), known(null))).toMatchObject({ end: after(1.5) });
  expect(e.wash(after(4.6), known(null))).toBeNull();
});

it('counts with two hours when the end is unknown, and says nothing in doubt', () => {
  const guess = { since: start, likely: true, busy: true, ends: null };
  expect(engine().wash(after(1), known(guess))).toMatchObject({ end: after(2) });
  const e = engine();
  e.wash(after(1), known(guess));
  expect(e.wash(after(1.1), known({ ...guess, likely: false }))).toBeNull();
});

it('knows for sure when a linked machine stops', () => {
  const e = engine();
  expect(e.wash(start, live('off'))).toBeNull();
  expect(e.wash(start, live('running'))).toMatchObject({ sure: false });
  expect(e.wash(after(1.7), live('off'))).toMatchObject({ end: after(1.7), sure: true });
});
