import http from 'node:http';
import type { AddressInfo } from 'node:net';

/** An imitated Daikin account that remembers what is asked of it: a heat pump with a boiler and two air conditioners, one of them offline. */
export async function startDaikin() {
  const d = {
    airco: { on: false, mode: 'heating', target: 21, up: true, streamer: 'off', fan: 'auto', level: 2, /** Without a purifier, and with a fan that only chooses for itself. */ plain: false }, home: 20, water: { target: 52, now: 49, settable: true }, up: true,
    /** How it answers a command: do it, do it without an answer, accept it but do nothing, or refuse it with a status. */
    onCommand: 'do' as 'do' | 'lose answer' | 'ignore' | number, left: 150, blocked: false, reads: 0,
    writes: [] as { path: string; body: { value: unknown; path?: string } }[], options: { clientId: 'voorbeeld', clientSecret: 'geheim', base: '', login: '' },
    close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); })
  };
  const room = (value: number, minValue: number, maxValue: number) => ({ setpoints: { roomTemperature: { settable: true, value, minValue, maxValue, stepValue: 0.5 } } });
  const blows = () => ({ fanSpeed: { currentMode: { settable: true, value: d.airco.fan, values: ['auto', 'quiet', 'fixed'] }, modes: { fixed: { settable: true, value: d.airco.level, minValue: 1, maxValue: 5, stepValue: 1 } } } }), itself = { fanSpeed: { currentMode: { settable: true, value: 'auto', values: ['auto'] } } };
  const airco = (id: string, name: string, up: boolean) => ({ id, deviceModel: 'dx4', isCloudConnectionUp: { value: up }, managementPoints: [{
    embeddedId: 'climateControl', managementPointType: 'climateControl', name: { value: name }, onOffMode: { settable: true, value: d.airco.on ? 'on' : 'off' }, operationMode: { settable: true, value: d.airco.mode, values: ['auto', 'cooling', 'dry', 'fanOnly', 'heating'] },
    sensoryData: { value: { roomTemperature: { value: 18.5 } } }, temperatureControl: { value: { operationModes: { heating: room(d.airco.target, 10, 31), cooling: room(25, 18, 33), dry: {} } } },
    ...(!d.airco.plain && { streamerMode: { settable: true, value: d.airco.streamer, values: ['on', 'off'] } }), fanControl: { value: { operationModes: { heating: d.airco.plain ? itself : blows(), cooling: blows(), fanOnly: blows(), dry: itself } } }
  }] });
  const all = () => [airco('ab-12', 'Zolder', d.airco.up), airco('cd-34', 'Logeerkamer', false), { id: 'pomp', deviceModel: 'Altherma', isCloudConnectionUp: { value: d.up }, managementPoints: [
    { embeddedId: 'climateControlMainZone', managementPointType: 'climateControl', onOffMode: { settable: true, value: 'on' }, operationMode: { value: 'heating' }, sensoryData: { value: { roomTemperature: { value: 20.5 }, outdoorTemperature: { value: 4 } } }, temperatureControl: { value: { operationModes: { heating: room(d.home, 12, 30) } } } },
    { embeddedId: 'domesticHotWaterTank', managementPointType: 'domesticHotWaterTank', heatupMode: { value: 'reheatOnly' }, onOffMode: { settable: true, value: 'on' }, sensoryData: { value: { tankTemperature: { value: d.water.now } } }, temperatureControl: { value: { operationModes: { heating: { setpoints: { domesticHotWaterTemperature: { settable: d.water.settable, value: d.water.target, minValue: 30, maxValue: 60, stepValue: 1 } } } } } } }
  ] }];
  const server = http.createServer((req, res) => {
    let text = '';
    req.on('data', (c) => { text += c; }).on('end', () => {
      const send = (status: number, data?: unknown) => res.writeHead(status, { 'content-type': 'application/json', 'x-ratelimit-remaining-day': String(--d.left), ...(status === 429 && { 'retry-after': '600' }) }).end(data === undefined ? undefined : JSON.stringify(data));
      if (req.url!.endsWith('/token')) return send(200, { access_token: 'a', refresh_token: 'r', expires_in: 3600 });
      if (d.blocked) return send(429, {});
      if (req.method === 'GET') { d.reads++; return send(200, all()); }
      const body = JSON.parse(text) as { value: unknown; path?: string };
      d.writes.push({ path: `${req.method} ${req.url}`, body });
      if (typeof d.onCommand === 'number') return send(d.onCommand, {});
      if (d.onCommand !== 'ignore') {
        if (req.url!.includes('/domesticHotWaterTank/')) d.water.target = body.value as number;
        else if (req.url!.includes('/pomp/')) d.home = body.value as number;
        else if (req.url!.endsWith('/onOffMode')) d.airco.on = body.value === 'on';
        else if (req.url!.endsWith('/operationMode')) d.airco.mode = body.value as string;
        else if (req.url!.endsWith('/streamerMode')) d.airco.streamer = body.value as string;
        else if (body.path?.endsWith('/currentMode')) d.airco.fan = body.value as string;
        else if (body.path?.endsWith('/fixed')) d.airco.level = body.value as number;
        else d.airco.target = body.value as number;
      }
      return d.onCommand === 'lose answer' ? req.socket.destroy() : send(204);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  d.options.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  d.options.login = `${d.options.base}/oidc`;
  return d;
}

export const daikinToken = () => ({ access: 'a', refresh: 'r', expires: Date.now() + 86_400_000 });
