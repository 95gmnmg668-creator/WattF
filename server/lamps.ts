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
import type { Lamp } from '../shared/types.ts';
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

export interface Talk { ask: (question: string) => Promise<string>; say: (line: string) => void }

/** By number or by name. A name that several lamps have picks none of them. */
function pick(list: Lamp[], answer: string): Lamp | undefined {
  const named = list.filter((l) => l.name.trim().toLowerCase() === answer.toLowerCase());
  return named.length ? (named.length === 1 ? named[0] : undefined) : /^\d+$/.test(answer) ? list[Number(answer) - 1] : undefined;
}

/** The bridge that someone linked before, or null. */
export function knownBridge(dir: string) {
  const found = savedSchema.safeParse(readJson(join(dir, 'bridge.json')));
  return found.success ? found.data : null;
}

/** Asks for the address and the button, unless this bridge was linked before. Changes no lamp. */
export async function linkBridge(dir: string, { ask, say }: Talk, pair = pairHue) {
  const known = knownBridge(dir);
  if (known) { await checkBridge(known.host); return known; }
  const host = await ask('IP-adres van je Hue Bridge: ');
  await checkBridge(host);
  const bridge = { host, key: await pair(host) };
  writeSafely(join(dir, 'bridge.json'), JSON.stringify(bridge));
  say('Gekoppeld. Er is nog geen lamp veranderd.');
  return bridge;
}

/** One lamp to the other state and back. Returns whether both worked. */
export async function tryLamp(dir: string, { ask, say }: Talk, pair = pairHue): Promise<boolean> {
  const bridge = await linkBridge(dir, { ask, say }, pair);
  const lamps = new HueLamps({ ...bridge, log: new CommandLog(dir) });
  const list = (await lamps.read()).lamps;
  list.forEach((l, i) => say(`${String(i + 1).padStart(2)}. ${l.name}: ${l.reachable ? (l.on ? 'aan' : 'uit') : 'geen verbinding'}`));
  let lamp: Lamp | undefined;
  while (!lamp) {
    const answer = (await ask('Met welke lamp mag ik het proberen? Nummer of naam, of Enter om te stoppen: ')).trim();
    if (!answer) { say('Gestopt. Er is geen lamp veranderd.'); return false; }
    lamp = pick(list, answer);
    if (!lamp) say('Die staat niet of vaker in de lijst. Typ het nummer dat voor de lamp staat.');
  }
  const { id, name, on: before } = lamp;

  const to = async (on: boolean) => {
    const { status, reason } = await lamps.set(id, on, 'person');
    say(status === 'confirmed' ? `${name} is nu ${on ? 'aan' : 'uit'}, meldt de bridge.` : `Niet gelukt. ${reason}.`);
    return status === 'confirmed';
  };
  const yes = async (on: boolean) => /^ja$/i.test(await ask(`Typ ja om ${name} ${on ? 'aan' : 'uit'} te zetten: `));
  if (!(await yes(!before))) { say('Gestopt. Er is geen lamp veranderd.'); return false; }
  if (!(await to(!before))) return false;
  if (!(await yes(before))) { say(`Gestopt. ${name} blijft ${before ? 'uit' : 'aan'}.`); return false; }
  if (!(await to(before))) return false;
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
