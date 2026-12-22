// Records what the imitated devices answer on every example day, for the preview that runs without a server.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Device } from '../shared/types.ts';
import { startWattf } from '../server/setup.ts';
import { EXAMPLES } from '../server/sim/house.ts';

const none = { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => [] };
const { engine, fake, stop } = await startWattf({ dir: join(import.meta.dirname, 'geen-data'), sources: none });
if (!fake || !engine.demo) throw new Error('the preview is only for the imitated home');
const variants: Device[] = [], known = new Map<string, number>(), days: Record<string, number[][]> = {};
for (const day of Object.keys(EXAMPLES)) {
  days[day] = [];
  for (let hour = 0; hour < 24; hour++) {
    Object.assign(engine.demo, { day, hour });
    await engine.hub.poll(true);
    days[day].push(engine.hub.devices().map((d) => {
      // counters and times differ on every read and are not shown
      const report = { ...d.report };
      delete report.importKwh;
      delete report.exportKwh;
      const device = { ...d, seen: d.seen && 1, report: { ...report, rooms: report.rooms?.map((r) => ({ ...r, since: null })) } }, text = JSON.stringify(device);
      if (!known.has(text)) { known.set(text, variants.length); variants.push(device); }
      return known.get(text)!;
    }));
  }
}
const devices = fake.config.devices.map(({ id, kind, name }) => ({ id, kind, name }));
writeFileSync(join(import.meta.dirname, 'devices.json'), JSON.stringify({ config: { location: fake.config.location, solarKwp: fake.config.solarKwp, devices }, variants, days }));
await stop();
