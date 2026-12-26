// Sums up the logbook, for finding faults and patterns. Reads only, and holds no names, addresses or readings.
//   npm run logboek          the last 7 days
//   npm run logboek -- 30    the last 30 days
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localDate, localHour } from '../shared/time.ts';
import { DATA_DIR } from './config.ts';
import { readLogbook, type Entry } from './logbook.ts';

const DAY = 86_400_000;
const NAMES: Record<string, string> = {
  wattf: 'WattF', screen: 'Scherm', prices: 'Stroomprijzen', weather: 'Weer', grid: 'Slimme meter', solar: 'Zonnepanelen', heatpump: 'Verwarming', boiler: 'Boiler', airco: 'Airco', dishwasher: 'Vaatwasser', lights: 'Lampen',
  tv: 'Tv', mediaplayer: 'Mediaspeler', syncbox: 'Sync Box', console: 'Spelcomputer', other: 'Overig'
};
const nameOf = (about: string) => about.replace(/^\w+/, (kind) => NAMES[kind] ?? kind);
const count = (list: Entry[]) => list.reduce((sum, e) => sum + (e.times ?? 1), 0);
const times = (n: number) => `${n} keer`;
const long = (minutes: number) => (minutes < 90 ? `${minutes} min` : minutes < 48 * 60 ? `${Math.round(minutes / 60)} uur` : `${Math.round(minutes / 1440)} dagen`);
const sum = (list: Entry[]) => list.reduce((s, e) => s + (e.minutes ?? 0), 0);

/** The two hours of the day in which at least half of it happened. null without a clear pattern. */
function usual(list: Entry[]): string | null {
  if (list.length < 4) return null;
  const at = (h: number) => list.filter((e) => { const x = Math.floor(localHour(e.at)); return x === h || x === (h + 1) % 24; }).length;
  const best = Array.from({ length: 24 }, (_, h) => h).reduce((a, b) => (at(b) > at(a) ? b : a));
  return at(best) >= list.length / 2 ? `vooral tussen ${best} en ${(best + 2) % 24} uur` : null;
}

/** The same texts together, most frequent first. */
function reasons(list: Entry[], most = 5): string[] {
  const found = new Map<string, number>();
  for (const e of list) found.set(e.text ?? 'zonder uitleg', (found.get(e.text ?? 'zonder uitleg') ?? 0) + (e.times ?? 1));
  return [...found].sort((a, b) => b[1] - a[1]).slice(0, most).map(([text, n]) => `${times(n)}: ${text}`);
}

export function report(all: Entry[], days: number, now = Date.now()): string {
  if (!all.length) return `In de laatste ${days} dagen staat er niets in het logboek.`;
  const only = (what: Entry['what'], about?: string) => all.filter((e) => e.what === what && (!about || e.about === about));
  const out = [`Logboek van WattF, ${localDate(all[0]!.at)} tot en met ${localDate(now)}`, '', 'WattF zelf'], crashes = only('crash'), slept = only('slept');
  out.push(`  ${times(only('start').length)} gestart, ${times(crashes.length)} onverwacht gestopt`);
  for (const line of reasons(crashes)) out.push(`    ${line}`);
  if (slept.length) out.push(`  ${times(slept.length)} sliep de computer, samen ${long(sum(slept))}`);
  if (only('full').length) out.push('  Op een dag was het logboek vol. Daarna is die dag niets meer genoteerd');
  const versions = [...new Set(only('start').flatMap((e) => e.text ?? []))];
  if (versions.length) out.push(`  ${versions.join(', ')}`);

  const abouts = [...new Set(all.map((e) => e.about))].sort();
  const links = abouts.flatMap((about) => {
    const lost = only('lost', about), back = only('back', about), hiccups = only('hiccup', about);
    if (!hiccups.length && !lost.length) return [];
    // a new reason while it was still gone is no second time
    let gone = false;
    const begun = all.filter((e) => { if (e.about !== about) return false; const first = e.what === 'lost' && !gone; gone = e.what === 'lost' || (gone && e.what !== 'back'); return first; });
    const open = gone ? ', nog niet terug' : '', when = usual(begun);
    return [`  ${nameOf(about)}: ${begun.length ? `${times(begun.length)} weg, samen ${long(sum(back))}${open}${when ? `, ${when}` : ''}. ` : ''}${times(count(hiccups))} geen of een verkeerd antwoord`, ...reasons([...lost, ...hiccups], 3).map((r) => `    ${r}`)];
  });
  if (links.length) out.push('', 'Verbindingen', ...links);

  const commands = abouts.flatMap((about) => {
    const list = only('command', about), wrong = list.filter((e) => e.status !== 'confirmed'), slowest = Math.max(0, ...list.filter((e) => e.status === 'confirmed').map((e) => e.seconds ?? 0));
    return list.length ? [`  ${nameOf(about)}: ${count(list) - count(wrong)} van ${count(list)} gelukt${slowest ? `, langzaamste ${String(slowest).replace('.', ',')} s` : ''}`, ...reasons(wrong, 3).map((r) => `    ${r}`)] : [];
  });
  if (commands.length) out.push('', 'Opdrachten', ...commands);

  const errors = abouts.flatMap((about) => { const list = only('error', about); return list.length ? [`  ${nameOf(about)}`, ...reasons(list, 10).map((r) => `    ${r}`)] : []; });
  if (errors.length) out.push('', 'Fouten', ...errors);
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const days = Math.min(90, Math.max(1, Math.round(Number(process.argv[2])) || 7)), dir = [join(DATA_DIR, 'meter'), DATA_DIR].find((d) => existsSync(join(d, 'logboek')));
  console.log(dir ? report(readLogbook(dir, Date.now() - days * DAY), days) : 'Er is nog geen logboek. WattF begint ermee zodra het draait.');
}
