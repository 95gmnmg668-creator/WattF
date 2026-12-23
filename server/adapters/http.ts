import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

const LARGEST = 5_000_000;

export interface LocalRequest { method?: 'GET' | 'POST' | 'PUT'; headers?: Record<string, string>; body?: unknown; /** Milliseconds for the whole answer. */ timeout?: number }

/** Builds a base URL from "192.168.x.y" or a complete URL. */
export const baseUrl = (host: string, scheme: 'http' | 'https') => (/^https?:\/\//.test(host) ? host.replace(/\/$/, '') : `${scheme}://${host}`);

/** An address that can only be inside the home. */
export function isHome(host: string): boolean {
  const name = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (isIP(name) === 4) return /^(10|127|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\./.test(name);
  if (isIP(name) === 6) return name === '::1' || /^f([cd]|e[89ab])/.test(name);
  return !name.includes('.') || /\.(local|lan|home|internal|home\.arpa|fritz\.box)$/.test(name);
}

/**
 * JSON or text from a device on the home network. These devices use their own certificates, which no
 * public authority signs, so inside the home the certificate is not checked. For any other host,
 * such as Home Assistant through the internet, it is.
 */
export function localRequest(url: string, { method = 'GET', headers = {}, body, timeout = 8000 }: LocalRequest = {}): Promise<{ status: number; text: string }> {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const secure = url.startsWith('https:');
  return new Promise((resolve, reject) => {
    const fail = (e: Error) => reject(e.name === 'AbortError' || e.name === 'TimeoutError' ? new Error('geen antwoord') : e);
    const options = { method, signal: AbortSignal.timeout(timeout), headers: { ...headers, ...(payload ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}) } };
    const done = (res: http.IncomingMessage) => {
      let text = '';
      res.setEncoding('utf8').on('data', (c: string) => { text += c; if (text.length > LARGEST) res.destroy(new Error('onverwacht antwoord')); }).on('end', () => resolve({ status: res.statusCode ?? 0, text })).on('error', fail);
    };
    const req = secure ? https.request(url, { ...options, rejectUnauthorized: !isHome(new URL(url).hostname) }, done) : http.request(url, options, done);
    req.on('error', fail).end(payload);
  });
}

export async function localJson(url: string, options?: LocalRequest): Promise<unknown> {
  const { status, text } = await localRequest(url, options);
  if (status < 200 || status > 299) throw new Error(`status ${status}`);
  return JSON.parse(text);
}
