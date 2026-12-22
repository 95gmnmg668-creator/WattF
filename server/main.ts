import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { createApp } from './app.ts';
import { startWattf } from './setup.ts';

const port = Number(process.env.PORT ?? 4780), host = process.env.HOST ?? '127.0.0.1';
const running = await startWattf();
const server = createApp(running.engine, join(import.meta.dirname, '..', 'dist'));
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Poort ${port} is al in gebruik. Draait WattF al? Kies anders een andere poort met PORT=4781.` : e.message);
  process.exit(1);
});
server.listen(port, host, () => {
  console.log(`WattF draait op http://localhost:${port}`);
  console.log(running.fake ? 'Voorbeeldwoning: echte prijzen en weer, nagebootste apparaten.' : 'Eigen woning, volgens data/config.json.');
  if (host === '0.0.0.0') {
    for (const net of Object.values(networkInterfaces()).flat()) if (net?.family === 'IPv4' && !net.internal) console.log(`Op je tablet: http://${net.address}:${port}`);
  }
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { server.closeAllConnections(); server.close(); void running.stop().then(() => process.exit(0)); });
