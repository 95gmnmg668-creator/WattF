import { mkdtempSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { startWattf } from '../server/setup.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'wattf-packed-'));
const sources = { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => [] };

it('sends text packed to who can unpack it, and pictures as they are', async () => {
  const web = folder(), text = 'const maan = 1;\n'.repeat(2000), running = await startWattf({ dir: folder(), sources });
  writeFileSync(join(web, 'a.js'), text);
  writeFileSync(join(web, 'b.webp'), text);
  const server = createApp(running, web).listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  const get = (path: string, accepts?: string) => new Promise<{ packed: string | undefined; body: Buffer }>((done, failed) => {
    http.get({ port: (server.address() as AddressInfo).port, path, headers: accepts ? { 'accept-encoding': accepts } : {} }, (res) => { const parts: Buffer[] = []; res.on('data', (d: Buffer) => parts.push(d)).on('end', () => done({ packed: res.headers['content-encoding'], body: Buffer.concat(parts) })); }).on('error', failed);
  });
  try {
    const small = await get('/a.js', 'gzip, deflate, br');
    expect(small.packed).toBe('gzip');
    expect(small.body.length).toBeLessThan(text.length / 10);
    expect(gunzipSync(small.body).toString()).toBe(text);
    for (const [path, accepts] of [['/a.js', undefined], ['/a.js', 'gzip;q=0, br'], ['/b.webp', 'gzip']] as const) {
      const plain = await get(path, accepts);
      expect(plain.packed).toBeUndefined();
      expect(plain.body.toString()).toBe(text);
    }
    const state = await get('/api/state', 'gzip'), whole = await get('/api/state');
    expect([state.packed, whole.packed]).toEqual(['gzip', undefined]);
    expect(Object.keys(JSON.parse(gunzipSync(state.body).toString()) as object)).toEqual(Object.keys(JSON.parse(whole.body.toString()) as object));
    // packing a few letters only makes them longer
    expect((await get('/api/code', 'gzip')).packed).toBeUndefined();
  } finally { server.close(); running.stop(); }
});
