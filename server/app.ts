import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { isIP } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { z } from 'zod';
import type { Engine } from './engine.ts';
import { isHome } from './adapters/http.ts';
import { settingsPatch } from './settings.ts';
import { EXAMPLES } from './sim/house.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json' };
const demoPatch = z.object({ day: z.enum(Object.keys(EXAMPLES) as [string, ...string[]]).nullable(), hour: z.number().min(0).max(23.99).nullable() }).strict();

const askBody = z.object({ text: z.string().trim().min(1).max(300), previous: z.object({ why: z.string().max(300).nullable(), heating: z.string().max(200).nullable() }).partial().strict().optional() }).strict();
const heatingAnswer = z.object({ id: z.string().max(200), yes: z.boolean() }).strict();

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

/** `asked` is called each time a screen asks for the current state. */
export function createApp(engine: Engine, webDir: string, asked?: () => void): http.Server {
  return http.createServer((req, res) => {
    const json = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body));
    void handle().catch((e: unknown) => {
      console.error(e);
      if (!res.headersSent) json(500, { error: 'Er ging iets mis in WattF' });
    });

    async function handle() {
      const path = new URL(req.url ?? '/', 'http://wattf').pathname;
      // only from this computer and the home network, also when a router would let someone in
      if (!isHome((req.socket.remoteAddress ?? '.').replace(/^::ffff:/, ''))) return json(403, { error: 'Alleen vanaf je eigen netwerk' });
      if (!isLocalName(req.headers.host)) return json(403, { error: 'Onbekend adres' });
      if (path === '/api/state' && req.method === 'GET') { asked?.(); return json(200, engine.state()); }
      if (path === '/api/ask' && req.method === 'POST') {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        const question = askBody.safeParse(body);
        if (!question.success) return json(400, { error: z.prettifyError(question.error) });
        return json(200, engine.ask(question.data.text, question.data.previous));
      }
      if (['/api/settings', '/api/demo', '/api/heating'].includes(path) && req.method === 'PUT') {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return json(403, { error: 'Niet toegestaan' });
        let body: unknown;
        try { body = await readBody(req); } catch { return json(400, { error: 'Ongeldige invoer' }); }
        if (path === '/api/settings') {
          const patch = settingsPatch.safeParse(body);
          if (!patch.success) return json(400, { error: z.prettifyError(patch.error) });
          engine.settings.update(patch.data);
          if ('place' in patch.data) await engine.refresh();
        } else if (path === '/api/heating') {
          const answer = heatingAnswer.safeParse(body);
          if (!engine.demo) return json(404, { error: 'Alleen in de voorbeeldwoning' });
          if (!answer.success) return json(400, { error: z.prettifyError(answer.error) });
          // an answer to an older question changes nothing: the screen then simply shows the current one
          engine.answerHeating(answer.data.id, answer.data.yes);
        } else {
          const patch = demoPatch.safeParse(body);
          if (!engine.demo) return json(404, { error: 'Alleen in de voorbeeldwoning' });
          if (!patch.success) return json(400, { error: z.prettifyError(patch.error) });
          engine.show(patch.data.day, patch.data.hour);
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
