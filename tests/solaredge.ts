import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { sunHeight } from '../server/adapters/solaredge-cloud.ts';
import type { Token } from '../server/tokens.ts';

const QUARTER = 900_000;

/** An imitated SolarEdge account with invented production. A code and every refresh token work once, as with the real service. */
export async function startSolaredge() {
  let valid = 'code-1', count = 0;
  const s = {
    requests: [] as string[],
    /** Watts in the quarter that begins then. null as SolarEdge does when it has heard nothing. */
    watts: (at: number): number | null => (sunHeight(at) > 3 ? 1200 : null),
    /** How it wants to be asked for a token. Projects that work with the real one differ. */ wants: 'json' as 'json' | 'form',
    status: 200, headers: {} as Record<string, string>, /** Replaces the answer. */ body: undefined as unknown,
    options: { clientId: 'voorbeeld', clientSecret: 'geheim', base: '', connect: 'https://connect.example' },
    close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); })
  };
  const server = http.createServer((req, res) => {
    let text = '';
    req.on('data', (c) => { text += c; }).on('end', () => {
      const url = new URL(req.url!, 'http://localhost'), reply = (status: number, data: unknown, headers = {}) => res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(data));
      s.requests.push(`${req.method} ${url.pathname}`);
      if (url.pathname === '/oauth2/token') {
        const json = req.headers['content-type'] === 'application/json';
        if (json !== (s.wants === 'json')) return reply(400, { error: 'invalid_request' });
        const form = (json ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text))) as Record<string, string>;
        if (!json) form.client_secret = Buffer.from(req.headers.authorization!.slice(6), 'base64').toString().split(':')[1]!;
        if (form.client_secret !== 'geheim' || (form.code ?? form.refresh_token) !== valid) return reply(400, { error: 'invalid_grant', message: `${form.client_secret} hoort niet bij ${form.code}` });
        if (form.code && form.redirect_uri !== 'http://localhost:8765/callback') return reply(400, { error: 'invalid_grant' });
        valid = `refresh-${++count}`;
        return reply(200, { access_token: `access-${count}`, refresh_token: valid, expires_in: 7200 });
      }
      if (req.headers.authorization !== `Bearer access-${count}`) return reply(401, {});
      if (s.status !== 200) return reply(s.status, {}, s.headers);
      const from = Date.parse(url.searchParams.get('from')!), to = Date.parse(url.searchParams.get('to')!);
      if (url.pathname !== '/sites/123/power' || url.searchParams.get('resolution') !== 'QUARTER_HOUR' || !(to - from <= 12 * 3_600_000)) return reply(400, {});
      const values = [];
      for (let at = Math.ceil(from / QUARTER) * QUARTER; at < to; at += QUARTER) values.push({ timestamp: new Date(at).toISOString().replace('.000Z', '+00:00'), value: s.watts(at) });
      return reply(200, s.body ?? { unit: 'W', resolution: 'QUARTER_HOUR', values });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  s.options.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return s;
}

/** A login that has to be renewed at the first request. */
export const solarToken = (): Token => ({ access: '', refresh: 'code-1', expires: 0 });
