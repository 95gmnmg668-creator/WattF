import { join } from 'node:path';
import { z } from 'zod';
import type { DeviceConfig } from './config.ts';
import { readJson, writeSafely } from './tokens.ts';

/** As long as fits in the list of devices. */
export const LONGEST = 20;
const MOST = 60;

const file = z.object({ list: z.array(z.object({ id: z.string().regex(/^eigen-[a-z0-9-]+$/), name: z.string().min(1), watts: z.number().positive().nullable() })) });
type Appliance = z.infer<typeof file>['list'][number];

const slug = (name: string) => name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The appliances that someone added by name, with what they take. A new name keeps the id, because recordings belong to that. */
export class OwnBox {
  list: Appliance[] = [];
  private path: string;

  /** `before`: names from the time when these were in meter.json. */
  constructor(dir: string, before: string[] = []) {
    this.path = join(dir, 'eigen.json');
    const raw = readJson(this.path), saved = file.safeParse(raw);
    if (saved.success) this.list = saved.data.list;
    else if (raw === undefined && before.length) for (const name of before) this.add(name);
  }

  get devices(): DeviceConfig[] { return this.list.map(({ id, name }) => ({ id, kind: 'other', name })); }

  /** null when there is no usable name, when it is there already, or when the list is full. */
  add(name: string): Appliance | null {
    const base = slug(name);
    if (!base || this.list.length >= MOST || this.list.some((a) => same(a.name, name))) return null;
    let id = `eigen-${base}`;
    for (let n = 2; this.list.some((a) => a.id === id); n++) id = `eigen-${base}-${n}`;
    const made = { id, name: name.trim(), watts: null };
    this.keep([...this.list, made]);
    return made;
  }

  rename(id: string, name: string): boolean {
    if (!slug(name) || !this.list.some((a) => a.id === id) || this.list.some((a) => a.id !== id && same(a.name, name))) return false;
    this.keep(this.list.map((a) => (a.id === id ? { ...a, name: name.trim() } : a)));
    return true;
  }

  measured(id: string, watts: number) { this.keep(this.list.map((a) => (a.id === id ? { ...a, watts: Math.round(watts) } : a))); }

  remove(id: string): boolean {
    if (!this.list.some((a) => a.id === id)) return false;
    this.keep(this.list.filter((a) => a.id !== id));
    return true;
  }

  private keep(list: Appliance[]) {
    writeSafely(this.path, JSON.stringify({ list }));
    this.list = list;
  }
}
