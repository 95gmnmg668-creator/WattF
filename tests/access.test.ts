import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Access, keyFrom } from '../server/access.ts';
import { createApp } from '../server/app.ts';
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
