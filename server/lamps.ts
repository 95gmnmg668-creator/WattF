// Tries whether WattF can switch one Philips Hue lamp. Someone picks the lamp and confirms every step.
//   npm run lampen
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { baseUrl, isHome, localJson } from './adapters/http.ts';
import { DATA_DIR } from './config.ts';
import { pairHue } from './connect.ts';
import { HueLamps } from './control/hue.ts';
import { CommandLog } from './control/log.ts';
import { problemIn } from './problem.ts';
import { readJson, writeSafely } from './tokens.ts';

/** What data/lampen/bridge.json holds. */
const savedSchema = z.object({ host: z.string(), key: z.string() });

/** Refuses anything that does not say itself that it is a Hue bridge. Needs no key and changes nothing. */
export async function checkBridge(host: string) {
  const { hostname } = new URL(baseUrl(host, 'https'));
  if (!isHome(hostname)) throw new Error('dit adres ligt niet in je eigen netwerk');
  const about = z.object({ bridgeid: z.string(), modelid: z.string().startsWith('BSB') }).safeParse(await localJson(`${baseUrl(host, 'https')}/api/config`));
  if (!about.success) throw new Error('op dit adres zit geen Hue Bridge');
}

interface Talk { ask: (question: string) => Promise<string>; say: (line: string) => void }

/** One lamp to the other state and back. Returns whether both worked. */
export async function tryLamp(dir: string, { ask, say }: Talk, pair = pairHue): Promise<boolean> {
  const file = join(dir, 'bridge.json'), found = savedSchema.safeParse(readJson(file));
  let bridge = found.success ? found.data : null;
  if (!bridge) {
    const host = await ask('IP-adres van je Hue Bridge: ');
    await checkBridge(host);
    bridge = { host, key: await pair(host) };
    writeSafely(file, JSON.stringify(bridge));
    say('Gekoppeld. Er is nog geen lamp veranderd.');
  } else await checkBridge(bridge.host);

  const lamps = new HueLamps({ ...bridge, log: new CommandLog(dir) });
  const list = (await lamps.list()).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  list.forEach((l, i) => say(`${String(i + 1).padStart(2)}. ${l.name}: ${l.reachable ? (l.on ? 'aan' : 'uit') : 'geen verbinding'}`));
  const answer = await ask('Met welke lamp mag ik het proberen? Nummer, of Enter om te stoppen: ');
  const lamp = /^\d+$/.test(answer) ? list[Number(answer) - 1] : undefined;
  if (!lamp) { say('Gestopt. Er is geen lamp veranderd.'); return false; }

  const to = async (on: boolean) => {
    const { status, reason } = await lamps.set(lamp.id, on, 'person');
    say(status === 'confirmed' ? `${lamp.name} is nu ${on ? 'aan' : 'uit'}, meldt de bridge.` : `Niet gelukt. ${reason}.`);
    return status === 'confirmed';
  };
  const yes = async (on: boolean) => /^ja$/i.test(await ask(`Typ ja om ${lamp.name} ${on ? 'aan' : 'uit'} te zetten: `));
  if (!(await yes(!lamp.on))) { say('Gestopt. Er is geen lamp veranderd.'); return false; }
  if (!(await to(!lamp.on))) return false;
  if (!(await yes(lamp.on))) { say(`Gestopt. ${lamp.name} blijft ${lamp.on ? 'uit' : 'aan'}.`); return false; }
  if (!(await to(lamp.on))) return false;
  say('De proef is gelukt. De lamp staat weer zoals hij stond.');
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  let waiting = false;
  // someone stops halfway with Ctrl+D
  terminal.once('close', () => { if (waiting) process.exit(1); });
  const ask = async (question: string) => { waiting = true; const answer = (await terminal.question(question)).trim(); waiting = false; return answer; };
  try {
    if (!(await tryLamp(join(DATA_DIR, 'lampen'), { ask, say: console.log }))) process.exitCode = 1;
  } catch (e) {
    const own = e instanceof Error && /netwerk|Hue Bridge|knop/.test(e.message) ? e.message : null;
    console.error(`Niet gelukt, er is geen lamp veranderd: ${own ?? problemIn(e) ?? 'geen antwoord op dit adres'}`);
    process.exitCode = 1;
  } finally {
    waiting = false;
    terminal.close();
  }
}
