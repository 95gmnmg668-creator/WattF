import { join } from 'node:path';
import { createApp } from './app.ts';
import { codeLines, serve } from './serve.ts';
import { startWattf } from './setup.ts';
import { VersionWatch } from './version.ts';

const running = await startWattf({ version: new VersionWatch() });
serve(createApp(running, join(import.meta.dirname, '..', 'dist')), process.env.HOST ?? '127.0.0.1',
  [running.fake ? 'Voorbeeldwoning: echte prijzen en weer, nagebootste apparaten.' : 'Eigen woning, volgens data/config.json.', ...codeLines(running.access)], () => running.stop());
