import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { isIP } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { z } from 'zod';
import type { Engine } from './engine.ts';
import { settingsPatch } from './settings.ts';
import { EXAMPLES } from './sim/house.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json' };
const demoPatch = z.object({ day: z.enum(Object.keys(EXAMPLES) as [string, ...string[]]).nullable(), hour: z.number().min(0).max(23.99).nullable() }).strict();

const askBody = z.object({ text: z.string().trim().min(1).max(300) }).strict();

/** Only names that belong to a home network. Keeps websites from reaching WattF through a DNS trick. */
export function isLocalName(host: string | undefined, extra = (process.env.WATTF_HOSTS ?? '').split(',')): boolean {
  const name = (host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
  return !!name && (isIP(name) > 0 || !name.includes('.') || /\.(local|lan|home|internal|home\.arpa|fritz\.box)$/.test(name) || extra.includes(name));
}

async function readBody(req: http.IncomingMessage): Promise<unknown> {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 20_000) throw new Error('te groot');
  }
  return JSON.parse(text);
}

export function createApp(engine: Engine, webDir: string): http.Server {
  return http.createServer((req, res) => {
    const json = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body));
    void handle().catch((e: unknown) => {
      console.error(e);
      if (!res.headersSent) json(500, { error: 'Er ging iets mis in WattF' });
    });

    async function handle() {
      const path = new URL(req.url ?? '/', 'http://wattf').pathname;
      if (!isLocalName(req.headers.host)) return json(403, { error: 'Onbekend adres' });
      if (path === '/api/state' && req.method === 'GET') return json(200, engine.state());
      if (path === '/api/ask' && req.method === 'POST') {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const question = askBody.safeParse(body);
        if (!question.success) return json(400, { error: z.prettifyError(question.error) });
        const { say, why, intent, steps } = engine.ask(question.data.text);
        return json(200, { say, why, intent, steps });
      }
      if ((path === '/api/settings' || path === '/api/demo') && req.method === 'PUT') {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        if (path === '/api/settings') {
          const patch = settingsPatch.safeParse(body);
          if (!patch.success) return json(400, { error: z.prettifyError(patch.error) });
          engine.settings.update(patch.data);
        } else {
          const patch = demoPatch.safeParse(body);
          if (!engine.demo) return json(404, { error: 'Alleen in de voorbeeldwoning' });
          if (!patch.success) return json(400, { error: z.prettifyError(patch.error) });
          Object.assign(engine.demo, patch.data);
          await engine.hub.poll(true);
        }
        return json(200, engine.state());
      }
      if (path.startsWith('/api/') || (req.method !== 'GET' && req.method !== 'HEAD')) return json(404, { error: 'Bestaat niet' });
      const wanted = join(webDir, normalize(decodeURIComponent(path)));
      const file = wanted.startsWith(webDir) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(webDir, 'index.html');
      if (!existsSync(file)) return json(404, { error: 'Het scherm is nog niet gebouwd. Gebruik npm start.' });
      res.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
        'cache-control': file.includes(join('dist', 'assets')) ? 'public, max-age=31536000, immutable' : 'no-cache',
        'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'"
      });
      createReadStream(file).pipe(res);
    }
  });
}
