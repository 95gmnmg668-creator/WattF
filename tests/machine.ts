import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

const text = async (req: IncomingMessage) => { let body = ''; for await (const part of req) body += String(part); return body; };

/** An imitated Bosch dishwasher that remembers its state, as far as the documentation describes it. */
export async function startMachine() {
  const m = {
    state: 'Ready', door: 'Closed', allowed: true, local: false, program: 'Dishcare.Dishwasher.Program.Eco50' as string | null, longest: 86_400, seconds: 4 * 3600, /** In percent, for a machine that tells. */ progress: null as number | null,
    /** A delay that someone set on the machine before, and what it does now. */
    kept: 0, delay: 0, extras: [] as string[],
    /** The programs it offers, each with its extra options. */
    offers: { Eco50: ['ExtraDry', 'HalfLoad'], Auto2: ['ExtraDry', 'HalfLoad', 'VarioSpeedPlus'], Kurz60: [], Intensiv70: ['ExtraDry'], MachineCare: [] } as Record<string, string[]>, broken: '', asked: [] as string[],
    /** How it answers a start: do it, refuse it with a status, do it without an answer, or stay silent and do nothing. */
    onStop: 'do' as 'do' | number | 'lose answer' | 'ignore', /** How many answers it says that it is still stopping. */ pumping: 0,
    onStart: 'do' as 'do' | number | 'lose answer' | 'ignore', writes: [] as { method: string; path: string; body: unknown }[], reads: 0, scopes: [] as string[], base: '', close() { server.closeAllConnections(); server.close(); }
  };
  const server = createServer((req, res) => { void (async () => {
    const path = decodeURIComponent(req.url!), body = await text(req);
    const send = (data: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data)); };
    if (path.startsWith('/security')) {
      const form = new URLSearchParams(body);
      if (form.has('scope')) m.scopes.push(form.get('scope')!);
      return send(path.includes('device_authorization') ? { device_code: 'd', user_code: 'ABCD', verification_uri: 'https://voorbeeld.test', expires_in: 300, interval: 0 } : { access_token: 'a', refresh_token: 'r', expires_in: 86_400 });
    }
    if (req.method !== 'GET') {
      m.writes.push({ method: req.method!, path, body: body ? JSON.parse(body) : null });
      if (req.method === 'DELETE') {
        if (typeof m.onStop === 'number') return send({ error: {} }, m.onStop);
        if (m.onStop !== 'ignore') m.state = m.state === 'Run' ? 'Aborting' : 'Ready';
        return m.onStop === 'do' ? res.writeHead(204).end() : req.socket.destroy();
      }
      if (typeof m.onStart === 'number') return send({ error: {} }, m.onStart);
      const options = (JSON.parse(body) as { data: { options: { key: string; value: number }[] } }).data.options;
      // a real machine falls back on the delay it still had
      if (m.onStart !== 'ignore') { m.delay = options.find((o) => o.key.endsWith('StartInRelative'))?.value ?? m.kept; m.state = m.delay ? 'DelayedStart' : 'Run'; }
      return m.onStart === 'do' ? res.writeHead(204).end() : req.socket.destroy();
    }
    m.reads++; m.asked.push(path.split('/VOORBEELD-1')[1] ?? path);
    if (path.endsWith('/status') && m.state === 'Aborting' && m.pumping-- <= 0) m.state = 'Finished';
    if (path.endsWith('/status')) return send({ data: { status: [
      { key: 'BSH.Common.Status.OperationState', value: `BSH.Common.EnumType.OperationState.${m.state}` }, { key: 'BSH.Common.Status.DoorState', value: `BSH.Common.EnumType.DoorState.${m.door}` },
      { key: 'BSH.Common.Status.RemoteControlStartAllowed', value: m.allowed }, { key: 'BSH.Common.Status.RemoteControlActive', value: true }, { key: 'BSH.Common.Status.LocalControlActive', value: m.local }
    ] } });
    if (path.endsWith('/programs/available')) return send({ data: { programs: Object.keys(m.offers).map((key) => ({ key: `Dishcare.Dishwasher.Program.${key}`, constraints: { execution: 'selectandstart' } })) } });
    if (m.broken && path.endsWith(m.broken)) return send({ error: {} }, 409);
    if (path.includes('/programs/available/')) return send({ data: { key: m.program, options: m.longest ? [{ key: 'BSH.Common.Option.StartInRelative', constraints: { min: 0, max: m.longest, stepsize: 60 } }, ...(m.offers[path.split('.').at(-1)!] ?? []).map((o) => ({ key: `Dishcare.Dishwasher.Option.${o}` }))] : [] } });
    if (path.includes('/programs/')) return m.program ? send({ data: { key: m.program, options: [{ key: 'BSH.Common.Option.RemainingProgramTime', value: m.seconds }, { key: 'BSH.Common.Option.StartInRelative', value: m.delay }, ...(m.progress == null ? [] : [{ key: 'BSH.Common.Option.ProgramProgress', value: m.progress }]), ...m.extras.map((key) => ({ key, value: true }))] } }) : send({ error: {} }, 404);
    return send({ data: { homeappliances: [{ haId: 'VOORBEELD-1', type: 'Dishwasher', connected: true }] } });
  })(); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  m.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return m;
}
