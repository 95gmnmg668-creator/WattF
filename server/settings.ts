import { join } from 'node:path';
import { z } from 'zod';
import { MOST_SETTLED, MOST_SHIFT, MOST_WEARERS } from '../shared/jacket.ts';
import { FLOORS, type Floor } from '../shared/lights.ts';
import { SKY_TIPS, type SkyKind } from '../shared/skytips.ts';
import { CONTRACTS } from '../shared/tariff.ts';
import type { Settings } from '../shared/types.ts';
import { readJson, writeSafely } from './tokens.ts';
import { findPlace } from './towns.ts';

const euros = z.number().min(0).max(5);
const fit = { shift: z.number().min(-MOST_SHIFT).max(MOST_SHIFT), settled: z.number().int().min(0).max(MOST_SETTLED) };
/** Tips that are gone. They may still be in a saved file, and refusing them would lose every other setting. */
const GONE = ['nice'] as const;
const tipsOff = z.array(z.enum([...SKY_TIPS, ...GONE])).max(SKY_TIPS.length + GONE.length).transform((ids) => ids.filter((id): id is SkyKind => (SKY_TIPS as readonly string[]).includes(id)));
const schema = z.object({
  contract: z.enum(['fixed', ...CONTRACTS.map((c) => c.id)] as [string, ...string[]]),
  fixedBuy: euros, fixedSell: euros, home: z.boolean(), worthDay: euros, worthNight: euros,
  dishwasherReady: z.number().int().min(0).max(23).nullable(), dishwasherNight: z.boolean(),
  place: z.string().refine((name) => findPlace(name) !== null, 'onbekende plaats').nullable(),
  keepReading: z.boolean(), keepAwake: z.boolean(), operateDaikin: z.boolean(), tipsOff,
  unloader: z.string().trim().max(14),
  wearers: z.array(z.object({ name: z.string().trim().max(14), ...fit, told: z.object({ date: z.string().max(10), feel: z.enum(['cold', 'fine', 'warm']), before: z.object(fit) }).nullable() })).max(MOST_WEARERS),
  deviceOrder: z.array(z.string().max(100)).max(100),
  floors: z.record(z.string().max(100), z.enum(FLOORS.map((f) => f.id) as [Floor, ...Floor[]])).refine((r) => Object.keys(r).length <= 100, 'te veel kamers'),
  downstairs: z.array(z.string().max(100)).max(100).nullable(), shortcuts: z.array(z.string().max(100)).max(20).nullable(), summerShortcuts: z.array(z.string().max(100)).max(20), aircoMode: z.enum(['heating', 'cooling', 'fanOnly']).nullable(), look: z.enum(['dark', 'light']),
  roomNames: z.record(z.string().max(60), z.string().max(14)).refine((r) => Object.keys(r).length <= 50, 'te veel kamers')
}).strict();
export const settingsPatch = schema.partial();

export const DEFAULTS: Settings = { contract: 'anwb', fixedBuy: 0.29, fixedSell: 0.06, home: true, worthDay: 0.2, worthNight: 0.1, dishwasherReady: 7, dishwasherNight: false, place: null, keepReading: true, keepAwake: false, operateDaikin: false, tipsOff: [], unloader: '', wearers: [], deviceOrder: [], floors: {}, downstairs: null, shortcuts: null, summerShortcuts: [], aircoMode: null, look: 'dark', roomNames: {} };

export class SettingsStore {
  current: Settings;
  /** Called after every change. */
  changed: () => void = () => {};
  private path: string | null;

  /** Without a directory the settings are kept in memory only, as in the demo. */
  constructor(dir: string | null) {
    this.path = dir && join(dir, 'settings.json');
    const saved = settingsPatch.safeParse(this.path ? readJson(this.path) : undefined);
    this.current = { ...DEFAULTS, ...(saved.success ? saved.data : {}) };
  }

  update(patch: Partial<Settings>) {
    const next = { ...this.current, ...patch };
    // first on disk: what cannot be kept does not count either
    if (this.path) writeSafely(this.path, JSON.stringify(next, null, 2));
    this.current = next;
    this.changed();
  }
}
