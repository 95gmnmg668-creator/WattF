import type { Report } from '../../shared/types.ts';
import { readRegisters } from './modbus.ts';
import type { Adapter } from './types.ts';

const FIRST = 40069, COUNT = 40;

/** SolarEdge inverter over Modbus TCP, using the SunSpec registers from SolarEdge's technical note. */
export function solaredge(target: { host: string; port: number; unit: number }): Adapter {
  return {
    // the inverter accepts one connection at a time, so do not ask too often
    via: 'SolarEdge', everyMs: 10_000,
    async read() { return parseInverter(await readRegisters(target, FIRST, COUNT)); }
  };
}

export function parseInverter(data: DataView): Report {
  const at = (register: number) => (register - FIRST) * 2;
  const model = data.getUint16(at(40069));
  if (model < 101 || model > 103) throw new Error('dit is geen SunSpec-omvormer');
  const scaled = (value: number, register: number) => value * 10 ** data.getInt16(at(register));
  const raw = data.getInt16(at(40083)), status = data.getUint16(at(40107));
  const report: Report = { activity: status === 4 || status === 5 ? 'running' : status === 7 ? 'unknown' : 'standby', importKwh: scaled(data.getUint32(at(40093)), 40095) / 1000 };
  // 0x8000 means "not available" in SunSpec; an inverter at night has no output
  if (raw !== -32768) report.power = { value: Math.max(0, scaled(raw, 40084)), quality: 'measured' };
  else if (status === 2) report.power = { value: 0, quality: 'reported' };
  return report;
}
