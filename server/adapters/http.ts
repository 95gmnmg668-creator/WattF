import http from 'node:http';
import https from 'node:https';

export interface LocalRequest { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: unknown }

/** Builds a base URL from "192.168.x.y" or a complete URL. */
export const baseUrl = (host: string, scheme: 'http' | 'https') => (/^https?:\/\//.test(host) ? host.replace(/\/$/, '') : `${scheme}://${host}`);

/**
 * JSON or text from a device on the home network. These devices use their own certificates, which no
 * public authority signs, so the certificate is not checked. Never use this for hosts on the internet.
 */
export function localRequest(url: string, { method = 'GET', headers = {}, body }: LocalRequest = {}): Promise<{ status: number; text: string }> {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const secure = url.startsWith('https:');
  return new Promise((resolve, reject) => {
    const options = { method, timeout: 5000, headers: { ...headers, ...(payload ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}) } };
    const done = (res: http.IncomingMessage) => {
      let text = '';
      res.setEncoding('utf8').on('data', (c: string) => { text += c; }).on('end', () => resolve({ status: res.statusCode ?? 0, text })).on('error', reject);
    };
    const req = secure ? https.request(url, { ...options, rejectUnauthorized: false }, done) : http.request(url, options, done);
    req.on('timeout', () => req.destroy(new Error('geen antwoord'))).on('error', reject).end(payload);
  });
}

export async function localJson(url: string, options?: LocalRequest): Promise<unknown> {
  const { status, text } = await localRequest(url, options);
  if (status < 200 || status > 299) throw new Error(`status ${status}`);
  return JSON.parse(text);
}
