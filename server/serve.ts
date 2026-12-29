import type http from 'node:http';
import { hostname, networkInterfaces } from 'node:os';
import type { Access } from './access.ts';
import { isHome } from './adapters/http.ts';

const port = Number(process.env.PORT ?? 4780);

/** What someone needs to open WattF on another device. Only in a window that someone looks at: without one, everything written here is kept in the log of the system. */
export function codeLines(access: Access | null, window = !!process.stdout.isTTY): string[] {
  if (!access) return [];
  if (!window) return [`De code voor een nieuw toestel: curl -s http://localhost:${port}/api/code`];
  const line = (code: string) => `Code voor een nieuw toestel: ${code}`;
  access.renewed = (code) => console.log(line(code));
  return [line(access.code)];
}

/** Shows the screen until someone presses Ctrl+C or closes the terminal; `stop` ends all reading. */
export function serve(server: http.Server, host: string, lines: string[], stop: () => Promise<void>) {
  server.on('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code === 'EADDRINUSE' ? `Poort ${port} is al in gebruik. Draait WattF al? Kies anders een andere poort met PORT=4781.` : e.message);
    process.exit(1);
  });
  server.listen(port, host, () => {
    console.log(`WattF draait op http://localhost:${port}`);
    for (const line of lines) console.log(line);
    if (host === '0.0.0.0') {
      // unlike a number, the name of a Mac stays the same
      if (hostname().toLowerCase().endsWith('.local')) console.log(`Voor een icoon op je iPhone: http://${hostname()}:${port}`);
      for (const net of Object.values(networkInterfaces()).flat()) if (net?.family === 'IPv4' && !net.internal && isHome(net.address)) console.log(`Op je telefoon of tablet, op dezelfde wifi: http://${net.address}:${port}`);
    }
  });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => { server.closeAllConnections(); server.close(); void stop().then(() => process.exit(0)); });
}
