import { join } from 'node:path';
import { createServer } from 'vite';
import { createApp } from './app.ts';
import { startWattf } from './setup.ts';
import { VersionWatch } from './version.ts';

const running = await startWattf({ version: new VersionWatch() });
createApp(running, join(import.meta.dirname, '..', 'dist')).listen(4781, '127.0.0.1');
const vite = await createServer({ server: { port: 4780, proxy: { '/api': 'http://127.0.0.1:4781' } } });
await vite.listen();
vite.printUrls();
