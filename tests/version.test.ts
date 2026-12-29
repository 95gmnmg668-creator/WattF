import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ownVersion, parseStamp, VersionWatch } from '../server/version.ts';
import { versionText } from '../shared/format.ts';

const sha = 'a'.repeat(40), other = 'b'.repeat(40), at = Date.UTC(2026, 11, 23, 17, 4, 31);

it('reads the stamp that GitHub puts in the zip', () => {
  const root = mkdtempSync(join(tmpdir(), 'wattf-'));
  mkdirSync(join(root, 'server'));
  const stamp = (text: string) => { writeFileSync(join(root, 'server', 'version.txt'), text); return ownVersion(root); };
  expect(stamp(`${sha} 2026-12-23T18:04:31+01:00\n`)).toEqual({ sha, at });
  expect(stamp('$Format:%H %cI$\n')).toBeNull();
  expect(parseStamp('')).toBeNull();
});

it('knows whether there is a newer version, and says nothing when it cannot know', async () => {
  let answer: () => Promise<{ sha: string; at: number }> = async () => ({ sha, at });
  const watch = new VersionWatch({ sha, at }, () => answer()), newest = async () => { await watch.look(); return watch.current!.newest; };
  const silent = async () => { throw new Error('geen internet'); };
  expect(watch.current).toMatchObject({ at, newest: null });
  expect(await newest()).toBe(true);
  answer = silent;
  expect(await newest()).toBeNull();
  answer = async () => ({ sha: other, at: at + 60_000 });
  expect(await newest()).toBe(false);
  answer = silent;
  expect(await newest()).toBe(false);
  // work that is not on main yet
  answer = async () => ({ sha: other, at: at - 60_000 });
  expect(await newest()).toBe(true);
});

it('looks again when someone opens the settings, but not at every tap', async () => {
  let asked = 0;
  const watch = new VersionWatch({ sha, at }, async () => { asked++; return { sha: asked > 1 ? other : sha, at: at + 60_000 * asked }; });
  await watch.look(0);
  await watch.lookSoon(60_000);
  expect(asked).toBe(1);
  expect(watch.current!.newest).toBe(true);
  await watch.lookSoon(120_000);
  expect(asked).toBe(2);
  expect(watch.current!.newest).toBe(false);
});

it('names the version by its date and time in the Netherlands', () => {
  expect(versionText({ at, newest: null })).toBe('Versie 23 dec 18:04');
  expect(versionText({ at, newest: true })).toBe('Versie 23 dec 18:04, de nieuwste');
  expect(versionText({ at, newest: false })).toBe('Versie 23 dec 18:04, er is een nieuwere');
});
