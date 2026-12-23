// Shows your own use from the HomeWizard P1 meter, and touches nothing else in the home.
//   npm run meter
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { baseUrl, isHome, localJson } from './adapters/http.ts';
import { createApp } from './app.ts';
import { DATA_DIR, parseConfig } from './config.ts';
import type { Sources } from './engine.ts';
import { serve } from './serve.ts';
import { startWattf } from './setup.ts';
import { readJson, writeSafely } from './tokens.ts';

/** Reading stops when no screen has asked for this long. */
const ASLEEP_AFTER = 120_000;

/** Refuses anything that does not say itself that it is a P1 meter. Only asks, like everything here. */
export async function checkMeter(host: string) {
  const { hostname } = new URL(baseUrl(host, 'http'));
  if (!isHome(hostname)) throw new Error('dit adres ligt niet in je eigen netwerk');
  const { product_type } = z.object({ product_type: z.string() }).parse(await localJson(`${baseUrl(host, 'http')}/api`));
  if (product_type !== 'HWE-P1') throw new Error('op dit adres zit geen P1-meter');
}

/** When these run is a choice, so WattF can say when to wait. They have no link: nothing is read from them. */
const HOUSEHOLD = [{ id: 'washer', kind: 'washer', name: 'Wasmachine' }, { id: 'dryer', kind: 'dryer', name: 'Droger' }, { id: 'dishwasher', kind: 'dishwasher', name: 'Vaatwasser' }];

/** WattF with the P1 meter as the only device it reads. A data/config.json with other devices is not used. */
export async function startMeter(host: string, { dir = join(DATA_DIR, 'meter'), sources, now = Date.now }: { dir?: string; sources?: Sources; now?: () => number } = {}) {
  let seen = -Infinity;
  const only = parseConfig({ devices: [{ id: 'p1', kind: 'grid', name: 'Slimme meter', link: { type: 'homewizard', host } }, ...HOUSEHOLD] });
  const running = await startWattf({ dir, sources, only, awake: () => now() - seen < ASLEEP_AFTER });
  return { ...running, asked: () => { seen = now(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = join(DATA_DIR, 'meter', 'meter.json'), saved = z.object({ host: z.string() }).safeParse(readJson(file));
  let host = process.argv[2] ?? (saved.success ? saved.data.host : '');
  if (!host) {
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    host = (await terminal.question('IP-adres van je P1-meter: ')).trim();
    terminal.close();
  }
  try {
    await checkMeter(host);
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    console.error(`Niet gelukt, er is niets veranderd: ${text.includes('403') ? 'de lokale API van de P1-meter staat uit' : e instanceof z.ZodError || e instanceof SyntaxError ? 'op dit adres zit geen P1-meter' : text}`);
    console.error('Ander adres proberen? Typ npm run meter -- en daarachter het adres.');
    process.exit(1);
  }
  writeSafely(file, JSON.stringify({ host }));
  const running = await startMeter(host);
  serve(createApp(running.engine, join(import.meta.dirname, '..', 'dist'), running.asked), process.env.HOST ?? '0.0.0.0', [
    'WattF leest alleen je P1-meter, en alleen zolang het scherm ergens open is. Prijzen en weer komen van internet.',
    'Stoppen: Control en C, of sluit dit venster.'
  ], () => running.stop());
}
