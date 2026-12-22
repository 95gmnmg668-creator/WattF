import type { Report } from '../../shared/types.ts';
import { baseUrl, localRequest } from './http.ts';
import type { Adapter } from './types.ts';

const INDOOR = '/dsiot/edge/adr_0100.dgc_status', OUTDOOR = '/dsiot/edge/adr_0200.dgc_status';

/** Daikin air conditioner on the home network. Older firmware has one local API, firmware 2.8 and later another. */
export function daikin({ host }: { host: string }): Adapter {
  const base = baseUrl(host, 'http');
  let modern: boolean | null = null;

  async function readClassic(): Promise<Report | null> {
    const control = await localRequest(`${base}/aircon/get_control_info`);
    if (control.status !== 200 || !control.text.startsWith('ret=OK')) return null;
    return parseClassic(control.text, (await localRequest(`${base}/aircon/get_sensor_info`)).text);
  }

  async function readModern(): Promise<Report> {
    // "op: 2" is a read in Daikin's protocol
    const { status, text } = await localRequest(`${base}/dsiot/multireq`, { method: 'POST', body: { requests: [{ op: 2, to: INDOOR }, { op: 2, to: OUTDOOR }] } });
    if (status === 404) throw new Error('geen lokale verbinding');
    if (status !== 200) throw new Error(`status ${status}`);
    return parseModern(JSON.parse(text));
  }

  return {
    via: 'Daikin', everyMs: 30_000,
    async read() {
      if (modern !== true) {
        // newer models may hang up on the older address, so always try both
        const report = await readClassic().catch((e: unknown) => { if (modern === false) throw e; return null; });
        if (report) { modern = false; return report; }
      }
      const report = await readModern();
      modern = true;
      return report;
    }
  };
}

const pairs = (text: string) => new Map(text.split(',').map((p) => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)] as const; }));
const number = (text: string | undefined) => (text === undefined || text.trim() === '' || Number.isNaN(Number(text)) ? undefined : Number(text));

export function parseClassic(controlText: string, sensorText: string): Report {
  const control = pairs(controlText), sensor = pairs(sensorText), on = control.get('pow') === '1';
  return { activity: on ? 'on' : 'off', temperature: number(sensor.get('htemp')), outside: number(sensor.get('otemp')), target: number(control.get('stemp')) };
}

interface Node { pn?: string; pv?: unknown; md?: { st?: number }; pch?: Node[] }

const TARGET: Record<string, string> = { '0100': 'p_03', '0200': 'p_02', '0300': 'p_1D' };

function signedLittleEndian(hex: unknown): number | undefined {
  if (typeof hex !== 'string' || !/^([0-9a-f]{2})+$/i.test(hex)) return undefined;
  const value = parseInt(hex.match(/../g)!.reverse().join(''), 16), size = 2 ** (hex.length * 4);
  return value >= size / 2 ? value - size : value;
}

/** Meter steps: low half byte is the number, high half byte a signed power of ten. */
const step = (st: number) => (st & 15) * 10 ** ((st >> 4) > 7 ? (st >> 4) - 16 : st >> 4);

export function parseModern(body: unknown): Report {
  const responses = (body as { responses?: { fr: string; pc?: Node }[] }).responses ?? [];
  const find = (from: string, path: string): Node | undefined =>
    path.split('/').reduce<Node | undefined>((n, name) => n?.pch?.find((c) => c.pn === name), responses.find((r) => r.fr === from)?.pc);
  const power = find(INDOOR, 'e_1002/e_A002/p_01')?.pv;
  if (power === undefined) throw new Error('onbekend antwoord van de airco');
  const mode = String(find(INDOOR, 'e_1002/e_3001/p_01')?.pv), key = TARGET[mode];
  const target = key ? signedLittleEndian(find(INDOOR, `e_1002/e_3001/${key}`)?.pv) : undefined;
  const outside = signedLittleEndian(find(OUTDOOR, 'e_1003/e_A00D/p_01')?.pv), meter = find(OUTDOOR, 'e_1003/e_A005/p_01');
  const report: Report = {
    activity: power === '01' ? 'on' : 'off', temperature: signedLittleEndian(find(INDOOR, 'e_1002/e_A00B/p_01')?.pv),
    target: target === undefined ? undefined : target / 2, outside: outside === undefined ? undefined : outside / 2
  };
  const count = typeof meter?.pv === 'string' && /^[0-9a-f]{6}$/i.test(meter.pv) ? signedLittleEndian(meter.pv + '00') : undefined;
  if (count !== undefined && meter?.md?.st) report.power = { value: count * step(meter.md.st), quality: 'measured' };
  return report;
}
