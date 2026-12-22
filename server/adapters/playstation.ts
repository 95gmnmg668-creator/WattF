import { createSocket } from 'node:dgram';
import type { Report } from '../../shared/types.ts';
import type { Adapter } from './types.ts';

/** PlayStation 5 answers a search message on the home network with "200 Ok" (on) or "620 Server Standby". */
export function playstation({ host, port }: { host: string; port: number }): Adapter {
  return {
    via: 'PlayStation', everyMs: 30_000,
    read: () => new Promise<Report>((resolve, reject) => {
      const socket = createSocket('udp4');
      const finish = (act: () => void) => { clearTimeout(timer); socket.close(); act(); };
      const timer = setTimeout(() => finish(() => reject(new Error('geen antwoord'))), 3000);
      socket.on('error', (e) => finish(() => reject(e)));
      socket.on('message', (message) => {
        const code = /^HTTP\/1\.1 (\d+)/.exec(message.toString())?.[1];
        finish(() => (code === '200' ? resolve({ activity: 'on' }) : code === '620' ? resolve({ activity: 'standby' }) : reject(new Error('onbekend antwoord'))));
      });
      socket.send('SRCH * HTTP/1.1\ndevice-discovery-protocol-version:00030010\n', port, host);
    })
  };
}
