import type { Engine } from '../server/engine.ts';
import type { Device } from '../shared/types.ts';

/** Keeps every different answer of the imitated devices once; `read` gives the numbers of the answers of this moment. */
export function recorder(engine: Engine) {
  const variants: Device[] = [], known = new Map<string, number>();
  return {
    variants,
    async read(): Promise<number[]> {
      await engine.hub.poll(true);
      return engine.hub.devices().map((d) => {
        // counters and times differ on every read and are not shown
        const report = { ...d.report };
        delete report.importKwh;
        delete report.exportKwh;
        const device = { ...d, seen: d.seen && 1, report: { ...report, rooms: report.rooms?.map((r) => ({ ...r, since: null })) } }, text = JSON.stringify(device);
        if (!known.has(text)) { known.set(text, variants.length); variants.push(device); }
        return known.get(text)!;
      });
    }
  };
}
