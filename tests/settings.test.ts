import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { settingsPatch, SettingsStore } from '../server/settings.ts';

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

it('keeps every setting of a file that still switches off a tip that is gone', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wattf-'));
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ contract: 'fixed', worthDay: 0.5, tipsOff: ['nice', 'frost'] }));
  expect(new SettingsStore(dir).current).toMatchObject({ contract: 'fixed', worthDay: 0.5, tipsOff: ['frost'] });
  expect(settingsPatch.parse({ home: false })).toEqual({ home: false });
  expect(settingsPatch.safeParse({ tipsOff: ['onzin'] }).success).toBe(false);
});
