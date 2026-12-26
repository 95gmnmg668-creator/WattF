// Sums up the logbook, for finding faults and patterns. Reads only, and holds no names, addresses or readings.
//   npm run logboek          the last 7 days
//   npm run logboek -- 30    the last 30 days
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localDate, localHour, startOfDay } from '../shared/time.ts';
import type { LogbookWeek } from '../shared/types.ts';
import { DATA_DIR } from './config.ts';
import { readLogbook, type Entry } from './logbook.ts';

const DAY = 86_400_000;
const NAMES: Record<string, string> = {
  wattf: 'WattF', screen: 'Scherm', prices: 'Stroomprijzen', weather: 'Weer', rain: 'Regen per 5 minuten', grid: 'Slimme meter', solar: 'Zonnepanelen', heatpump: 'Verwarming', boiler: 'Boiler', airco: 'Airco', dishwasher: 'Vaatwasser', lights: 'Lampen',
  tv: 'Tv', mediaplayer: 'Mediaspeler', syncbox: 'Sync Box', console: 'Spelcomputer', other: 'Overig'
};
const nameOf = (about: string) => about.replace(/^\w+/, (kind) => NAMES[kind] ?? kind);
const count = (list: Entry[]) => list.reduce((sum, e) => sum + (e.times ?? 1), 0);
const times = (n: number) => `${n} keer`;
const long = (minutes: number) => (minutes < 90 ? `${minutes} min` : minutes < 48 * 60 ? `${Math.round(minutes / 60)} uur` : `${Math.round(minutes / 1440)} dagen`);
const sum = (list: { minutes?: number }[]) => list.reduce((s, e) => s + (e.minutes ?? 0), 0);

/** Each time that something was gone. A new reason while it was still gone is no second time, and after a restart nobody knows how long it went on. */
function outages(all: Entry[], about: string) {
  const found: { at: number; to: number | null; minutes: number }[] = [];
  for (const e of all) {
    const last = found.at(-1), open = last?.to === null;
    if (e.what === 'lost' && e.about === about && !open) found.push({ at: e.at, to: null, minutes: 0 });
    else if (open && ((e.what === 'back' && e.about === about) || e.what === 'start')) Object.assign(last, { to: e.at, minutes: e.what === 'back' ? e.minutes ?? 0 : Math.round((e.at - last.at) / 60_000) });
  }
  return found;
}

/** The two hours of the day in which at least half of it happened. null without a clear pattern. */
function usual(list: { at: number }[]): string | null {
  if (list.length < 3) return null;
  const at = (h: number) => list.filter((e) => { const x = Math.floor(localHour(e.at)); return x === h || x === (h + 1) % 24; }).length;
  const best = Array.from({ length: 24 }, (_, h) => (h + 23) % 24).reduce((a, b) => (at(b) >= at(a) ? b : a));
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
    const lost = only('lost', about), hiccups = only('hiccup', about);
    if (!hiccups.length && !lost.length) return [];
    const begun = outages(all, about), open = begun.at(-1)?.to === null ? ', nog niet terug' : '', when = usual(begun);
    return [`  ${nameOf(about)}: ${begun.length ? `${times(begun.length)} weg, samen ${long(sum(begun))}${open}${when ? `, ${when}` : ''}. ` : ''}${hiccups.length ? `${times(count(hiccups))} geen of een verkeerd antwoord` : ''}`.trimEnd(), ...reasons([...lost, ...hiccups], 3).map((r) => `    ${r}`)];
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

const moment = new Intl.DateTimeFormat('nl-NL', { timeZone: 'Europe/Amsterdam', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** What stands in the logbook line by line, the newest last. */
const lines = (all: Entry[], most = 200) => all.slice(-most).map(({ at, what, about, times: n, minutes, seconds, action, by, status, text }) =>
  [moment.format(at), what, about, action, by, status, n && `${n}x`, minutes != null && `${minutes} min`, seconds != null && `${seconds} s`, text?.replace(/\s*\n\s*/g, ' | ')].filter((x) => x).join(' '));

/** For Claude: the summary, and below it what happened when. */
export const forClaude = (all: Entry[], days: number, now = Date.now()) => [report(all, days, now), ...(all.length ? ['', 'Regel voor regel, de laatste onderaan', ...lines(all)] : [])].join('\n');

const often = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** The last seven days for on the screen, with the one thing that stands out. `all` may go back further. */
export function weekOf(all: Entry[], devices: { about: string; name: string }[], begun: number, now = Date.now()): LogbookWeek {
  const days = Array.from({ length: 7 }, (_, i) => startOfDay(now, i - 6)), from = days[0]!, first = startOfDay(begun);
  const within = all.filter((e) => e.at >= from), marks = (moments: { at: number; to?: number | null }[]) => days.map((day) => (day < first ? null : moments.some((m) => m.at < startOfDay(day + DAY / 2, 1) && (m.to === undefined ? m.at : m.to ?? now) >= day)));
  const rows = [...devices, { about: 'prices', name: 'Stroomprijzen' }, { about: 'weather', name: 'Weer' }, { about: 'rain', name: 'Regen per 5 minuten' }, { about: 'screen', name: 'Schermen' }, { about: 'wattf', name: 'WattF zelf' }].map(({ about, name }) => {
    const own = within.filter((e) => e.about === about), gone = outages(all, about).filter((o) => (o.to ?? now) >= from), commands = own.filter((e) => e.what === 'command'), failed = commands.filter((e) => e.status !== 'confirmed');
    const errors = own.filter((e) => e.what === 'error'), crashes = own.filter((e) => e.what === 'crash'), hiccups = count(own.filter((e) => e.what === 'hiccup')), open = gone.at(-1)?.to === null;
    // a restart ends what was going on, so what is open lasts until now
    const minutes = gone.reduce((s, o) => s + (o.to === null ? Math.round((now - o.at) / 60_000) : o.minutes), 0);
    const how = [gone.length && `${times(gone.length)} weg, samen ${long(minutes)}`, crashes.length && `${times(crashes.length)} onverwacht gestopt`, failed.length && `${often(count(failed), 'opdracht', 'opdrachten')} mislukt`, errors.length && often(count(errors), 'fout', 'fouten')].filter((x) => x).join(', ')
      || (commands.length ? `${count(commands)} van ${count(commands)} gelukt` : hiccups ? often(hiccups, 'hapering', 'haperingen') : 'geen problemen gezien');
    const said = gone.length ? { title: open ? `${name} is nu weg.` : `${name} viel ${times(gone.length)} weg.`, text: `Samen ${long(minutes)}${gone.length > 1 && usual(gone) ? `, ${usual(gone)}` : ''}.` }
      : crashes.length ? { title: `WattF stopte ${times(crashes.length)} onverwacht.`, text: `${crashes.at(-1)!.text ?? ''}.` }
      : failed.length ? { title: `${name}: ${often(count(failed), 'opdracht', 'opdrachten')} mislukt.`, text: `${failed.at(-1)!.text ?? 'Zonder uitleg'}.` }
      : errors.length ? { title: about === 'screen' ? 'Een scherm gaf een fout.' : 'Er ging iets mis in WattF.', text: 'Kopieer het logboek, dan kan Claude zoeken waar het zit.' } : null;
    const marked = marks([...gone, ...crashes, ...failed, ...errors]);
    return { about, open, said, name, how, days: marked, weight: marked.filter((d) => d).length + (open ? 10 : 0) };
  }).filter((r) => r.about !== 'screen' || r.said);
  const top = rows.filter((r) => r.said).sort((a, b) => b.weight - a.weight)[0]?.said ?? (first > from
    ? { title: 'Nog niets gezien dat misging.', text: 'Het logboek is net begonnen. Patronen zie je na een paar weken.' } : { title: 'Geen problemen gezien deze week.', text: '' });
  return { days, rows: rows.map(({ name, how, days }) => ({ name, how, days })), title: top.title, text: top.text.replace(/\.\.$/, '.'), copy: forClaude(all, 30, now) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const days = Math.min(90, Math.max(1, Math.round(Number(process.argv[2])) || 7)), dir = [join(DATA_DIR, 'meter'), DATA_DIR].find((d) => existsSync(join(d, 'logboek')));
  console.log(dir ? forClaude(readLogbook(dir, Date.now() - days * DAY), days) : 'Er is nog geen logboek. WattF begint ermee zodra het draait.');
}
