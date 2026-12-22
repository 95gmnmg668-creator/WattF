// Records what the imitated devices answer on every example day, for the preview that runs without a server.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startWattf } from '../server/setup.ts';
import { recorder } from './recorder.ts';
import { EXAMPLES } from '../server/sim/house.ts';

const none = { market: async () => ({ slots: [], used: [], failed: [], checked: 0, differs: 0 }), weather: async () => [] };
const { engine, fake, stop } = await startWattf({ dir: join(import.meta.dirname, 'geen-data'), sources: none });
if (!fake || !engine.demo) throw new Error('the preview is only for the imitated home');
const { variants, read } = recorder(engine), days: Record<string, number[][]> = {};
for (const day of Object.keys(EXAMPLES)) {
  days[day] = [];
  for (let hour = 0; hour < 24; hour++) {
    engine.show(day, hour);
    days[day].push(await read());
  }
}
const devices = fake.config.devices.map(({ id, kind, name }) => ({ id, kind, name }));
writeFileSync(join(import.meta.dirname, 'devices.json'), JSON.stringify({ config: { location: fake.config.location, solarKwp: fake.config.solarKwp, devices }, variants, days }));
await stop();
