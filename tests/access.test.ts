import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Access, UNUSED, keyFrom, kindOf } from '../server/access.ts';
import { createApp } from '../server/app.ts';
import { codeLines } from '../server/serve.ts';
import { startWattf, type Running } from '../server/setup.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-access-'));
const sources = { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => [] };
const PHONE = '192.168.1.20', COMPUTER = '127.0.0.1', wrongFor = (a: Access) => (a.code === '000000' ? '000001' : '000000');

let dir: string, running: Running, web: string, asked: number;
beforeEach(async () => {
  dir = folder();
  web = folder();
  asked = 0;
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ devices: [{ id: 'dishwasher', kind: 'dishwasher', name: 'Vaatwasser' }] }));
  writeFileSync(join(web, 'index.html'), '<title>WattF</title>');
  running = await startWattf({ dir, sources });
});
afterEach(() => running.stop());

interface Ask { from?: string; method?: string; body?: unknown; cookie?: string; origin?: string }

/** One request as it would come from another device. */
function send(path: string, { from = PHONE, method = 'GET', body, cookie, origin }: Ask = {}, app = running) {
  const server = createApp(app, web, () => { asked++; });
  const req = Object.assign(Readable.from(body === undefined ? [] : [JSON.stringify(body)]), { method, url: path, headers: { host: '192.168.1.5:4780', cookie, origin }, socket: { remoteAddress: from } });
  return new Promise<{ status: number; cookie?: string }>((done) => {
    const headers: Record<string, string> = {};
    const res = {
      headersSent: false, setHeader(name: string, value: string) { headers[name] = value; }, on() { return res; }, once() { return res; }, emit() { return true; }, write() { return true; },
      writeHead(status: number) { done({ status, cookie: headers['set-cookie'] }); return res; }, end() { return res; }
    };
    server.emit('request', req, res);
  });
}
const enter = (code: string, more: Ask = {}) => send('/api/enter', { method: 'POST', body: { code }, ...more });

it('shows and changes nothing without the code', async () => {
  expect((await send('/api/state')).status).toBe(401);
  expect((await send('/api/state', { cookie: 'wattf=verzonnen' })).status).toBe(401);
  expect((await send('/api/settings', { method: 'PUT', body: { dishwasherNight: true } })).status).toBe(401);
  expect((await send('/api/ask', { method: 'POST', body: { text: 'hoi' } })).status).toBe(401);
  // the code itself, and the readings, are only for who is already in
  expect((await send('/api/code')).status).toBe(401);
  expect((await send('/api/backup')).status).toBe(401);
  expect((await send('/api/update', { method: 'PUT', body: { at: 1 } })).status).toBe(401);
  expect(running.engine.settings.current.dishwasherNight).toBe(false);
  // someone without the code does not keep WattF reading the devices either
  expect(asked).toBe(0);
  // the empty screen itself opens, to type the code
  expect((await send('/')).status).toBe(200);
});

it('lets a device in once it has the code, also after a restart', async () => {
  const { status, cookie } = await enter(running.access!.code);
  expect(status).toBe(200);
  expect(cookie).toMatch(/; HttpOnly; SameSite=Strict$/);
  const key = cookie!.split(';')[0]!;
  expect((await send('/api/state', { cookie: `iets=1; ${key}` })).status).toBe(200);
  expect((await send('/api/settings', { method: 'PUT', body: { dishwasherNight: true }, cookie: key })).status).toBe(200);
  // every visit makes the browser keep it longer
  expect((await send('/', { cookie: key })).cookie).toBe(cookie);

  const file = join(dir, 'access.json'), old = running.access!.code;
  expect(readFileSync(file, 'utf8')).not.toContain(keyFrom(key));
  expect(statSync(file).mode & 0o077).toBe(0);
  await running.stop();
  running = await startWattf({ dir, sources });
  expect((await send('/api/state', { cookie: key })).status).toBe(200);
  if (running.access!.code !== old) expect((await enter(old)).status).toBe(403);
});

it('needs no code on the computer itself or in the example home', async () => {
  expect((await send('/api/state', { from: COMPUTER })).status).toBe(200);
  expect((await send('/api/state', { from: '::ffff:127.0.0.1' })).status).toBe(200);
  const example = await startWattf({ dir: folder(), sources });
  try {
    expect(example.access).toBeNull();
    expect((await send('/api/state', {}, example)).status).toBe(200);
  } finally { await example.stop(); }
});

it('does not let anyone guess', async () => {
  const access = new Access(folder()), wrong = wrongFor(access);
  for (let i = 0; i < 5; i++) expect(access.enter(wrong, 0)).toBe('wrong');
  expect(access.enter(access.code, 59_999)).toBe('wait');
  // one try a minute from here
  expect(access.enter(wrong, 60_000)).toBe('wrong');
  expect(access.enter(wrong, 60_001)).toBe('wait');
  expect(access.enter(access.code, 120_000)).toHaveProperty('key');
  expect(access.enter(wrong, 120_001)).toBe('wrong');
  expect(access.enter(access.code, 120_002)).toHaveProperty('key');
});

it('refuses other websites and nonsense', async () => {
  const code = running.access!.code;
  expect((await enter(code, { origin: 'https://elders.example' })).status).toBe(403);
  expect((await enter(code, { origin: 'null' })).status).toBe(403);
  expect((await enter(code, { origin: 'http://192.168.1.5:4780' })).status).toBe(200);
  expect((await send('/api/enter', { method: 'POST', body: { code: 5 } })).status).toBe(400);
  expect((await enter(wrongFor(running.access!))).status).toBe(403);
});

it('lets a phone without the code hand in the calendar, but not make the address for it', async () => {
  expect((await send('/api/agenda', { method: 'PUT', body: { link: true } })).status).toBe(401);
  const path = `/api/agenda/${running.engine.calendar!.link()}`;
  expect((await send(path, { method: 'POST', body: { tijden: '', titels: '' } })).status).toBe(200);
  expect((await send('/api/state', { cookie: `wattf=${path.split('/').at(-1)}` })).status).toBe(401);
  expect((await send(path)).status).toBe(401);
});

const DAY = 24 * 3600_000, IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)';
const admit = (a: Access, now: number, browser?: string) => (a.enter(a.code, now, browser) as { key: string }).key;

it('removes one device and lets the others stay', async () => {
  const phone = (await enter(running.access!.code)).cookie!.split(';')[0]!, tablet = (await enter(running.access!.code)).cookie!.split(';')[0]!;
  const old = running.access!.code, lost = running.access!.list(keyFrom(phone)).find((d) => d.own)!;
  expect((await send('/api/devices')).status).toBe(401);
  expect((await send('/api/devices', { method: 'PUT', body: { remove: lost.id } })).status).toBe(401);
  expect((await send('/api/devices', { method: 'PUT', body: { remove: lost.id }, cookie: tablet, origin: 'https://elders.example' })).status).toBe(403);
  expect((await send('/api/state', { cookie: phone })).status).toBe(200);

  expect((await send('/api/devices', { method: 'PUT', body: { remove: lost.id }, cookie: tablet })).status).toBe(200);
  expect((await send('/api/state', { cookie: phone })).status).toBe(401);
  expect((await send('/api/state', { cookie: tablet })).status).toBe(200);
  // it may have seen the code, so that one is over too
  expect(running.access!.code).not.toBe(old);
  expect((await enter(old)).status).toBe(403);
  expect(new Access(dir).knows(keyFrom(phone))).toBe(false);
  expect(new Access(dir).knows(keyFrom(tablet))).toBe(true);
});

it('changes nothing for a device it does not have', () => {
  const access = new Access(folder(), 0), key = admit(access, 0), { code } = access;
  expect(access.remove('verzonnen')).toBe(false);
  expect(access.code).toBe(code);
  expect(access.knows(key, 0)).toBe(true);
});

it('asks for the code again after 90 days without use', () => {
  const place = folder(), access = new Access(place, 0), used = admit(access, 0), unused = admit(access, 0);
  expect(access.knows(used, UNUSED - DAY)).toBe(true);
  expect(access.knows(unused, UNUSED + DAY)).toBe(false);
  expect(access.knows(used, UNUSED + DAY)).toBe(true);
  expect(new Access(place).list(used, UNUSED + DAY)).toHaveLength(1);
  // the next one that comes in clears it away
  admit(access, UNUSED + DAY);
  expect(JSON.parse(readFileSync(join(place, 'access.json'), 'utf8')).devices).toHaveLength(2);
});

it('keeps devices from before this was kept track of, however long ago they came in', () => {
  const place = folder(), first = new Access(place, 0), key = admit(first, 0), file = join(place, 'access.json');
  const [{ hash }] = JSON.parse(readFileSync(file, 'utf8')).devices;
  writeFileSync(file, JSON.stringify({ devices: [{ hash, added: 0 }, { hash: 'f'.repeat(64), added: 0 }] }));
  const start = 300 * DAY, access = new Access(place, start);
  expect(access.list(undefined, start)).toMatchObject([{ name: 'Toestel', seen: null }, { name: 'Toestel', seen: null }]);
  expect(access.knows(key, start + DAY, IPHONE)).toBe(true);
  expect(access.list(key, start + DAY)).toMatchObject([{ seen: null, own: false }, { name: 'iPhone', seen: start + DAY, own: true }]);
  // a restart does not begin the count again
  expect(new Access(place, start + 50 * DAY).list(key, start + 91 * DAY)).toHaveLength(1);
});

it('does not write to the memory card at every question', () => {
  const place = folder(), access = new Access(place, 0), key = admit(access, 0, IPHONE), file = join(place, 'access.json'), before = readFileSync(file, 'utf8');
  access.knows(key, 30 * 60_000);
  expect(readFileSync(file, 'utf8')).toBe(before);
  access.knows(key, 61 * 60_000);
  expect(readFileSync(file, 'utf8')).not.toBe(before);
  expect(before).not.toContain(key);
});

it('names a device by its browser', () => {
  expect(kindOf(IPHONE)).toBe('iPhone');
  expect(kindOf('Mozilla/5.0 (Linux; Android 16; SM-X230) AppleWebKit/537.36 Chrome/140.0 Safari/537.36')).toBe('Android-tablet');
  expect(kindOf('Mozilla/5.0 (Linux; Android 16) Chrome/140.0 Mobile Safari/537.36')).toBe('Android-telefoon');
  expect(kindOf()).toBe('Toestel');
});

it('shows the code only in a window that someone looks at', () => {
  const access = new Access(folder(), 0), key = admit(access, 0), log = vi.spyOn(console, 'log').mockImplementation(() => {});
  expect(codeLines(access, false).join()).not.toContain(access.code);
  access.remove(access.list(key, 0)[0]!.id);
  expect(log).not.toHaveBeenCalled();
  expect(codeLines(access, true).join()).toContain(access.code);
  access.remove(access.list(admit(access, 0), 0)[0]!.id);
  expect(log).toHaveBeenCalledWith(expect.stringContaining(access.code));
  expect(codeLines(null)).toEqual([]);
  log.mockRestore();
});
