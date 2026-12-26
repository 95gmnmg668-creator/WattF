import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SettingsStore } from '../server/settings.ts';

it('changes nothing when it cannot be saved', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wattf-')), store = new SettingsStore(dir), path = join(dir, 'settings.json');
  let changed = 0;
  store.changed = () => { changed++; };
  // a folder in the place of the file, so writing it fails
  mkdirSync(join(path, 'bezet'), { recursive: true });
  expect(() => store.update({ operateDaikin: true })).toThrow();
  expect([store.current.operateDaikin, changed]).toEqual([false, 0]);
  rmSync(path, { recursive: true });
  store.update({ operateDaikin: true });
  expect([store.current.operateDaikin, changed, new SettingsStore(dir).current.operateDaikin]).toEqual([true, 1, true]);
});
