import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';

const POWER = 'ssap://com.webos.service.tvpower/power/getPowerState', OFF = 'ssap://system/turnOff';

/** An imitated LG television, as far as lgtv2 and other projects describe it. In standby the off command switches it on. */
export async function startTelevision(port = 0) {
  const server = new WebSocketServer({ host: '127.0.0.1', port });
  const tv = {
    state: 'Active', processing: undefined as string | undefined, key: 'sleutel',
    /** What it does with the off command: go to standby, disappear without an answer, accept it but stay on, refuse, or stay silent. */
    onOff: 'standby' as 'standby' | 'vanish' | 'ignore' | 'denied' | 'error' | 'silent',
    /** How it answers someone without a valid key. */
    onStranger: 'prompt' as 'prompt' | 'accept' | 'refuse', prompts: 0,
    /** How long it takes to answer the off command, in ms. */
    slow: 0, offs: 0, port: 0, get address() { return { host: '127.0.0.1', port: tv.port, secure: false }; },
    close() { server.clients.forEach((c) => c.terminate()); server.close(); }
  };
  server.on('connection', (ws) => ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString()) as { id: string; type: string; uri?: string; payload?: Record<string, unknown> };
    const send = (type: string, payload: object, error?: string) => { setTimeout(() => ws.send(JSON.stringify({ type, id: m.id, payload, error })), m.uri === OFF ? tv.slow : 0); };
    if (m.type === 'register') {
      if (m.payload?.['client-key'] === tv.key) return send('registered', { 'client-key': tv.key });
      tv.prompts++;
      if (tv.onStranger === 'refuse') return send('error', {}, '403 User rejected pairing');
      send('response', { pairingType: 'PROMPT', returnValue: true });
      if (tv.onStranger === 'accept') send('registered', { 'client-key': tv.key });
      return;
    }
    if (m.uri === POWER) return send('response', { returnValue: true, state: tv.state, ...(tv.processing && { processing: tv.processing }) });
    if (m.uri !== OFF) return send('error', {}, '404 no such service or method');
    tv.offs++;
    if (tv.onOff === 'denied') return send('error', {}, '401 insufficient permissions');
    if (tv.onOff === 'error') return send('error', {}, '500 Application error');
    if (tv.onOff === 'silent') return;
    if (tv.onOff === 'vanish') return tv.close();
    if (tv.onOff === 'standby') tv.state = tv.state === 'Active Standby' ? 'Active' : 'Active Standby';
    send('response', { returnValue: true });
  }));
  await new Promise<void>((r) => server.once('listening', r));
  tv.port = (server.address() as AddressInfo).port;
  return tv;
}
