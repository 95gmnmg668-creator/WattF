import { COOLED } from '../../shared/boiler.ts';
import { at, capital, clock, degrees, euro, moment, monthName, period, watts } from '../../shared/format.ts';
import { about, recognisable } from './Own.tsx';
import { fanName } from './Climate.tsx';
import type { Activity, CommandStatus, Device, Kind, State } from '../../shared/types.ts';

const QUARTER = 15 * 60_000;
const ACTIVITY: Record<Activity, string> = { offline: 'Offline', on: 'Aan', off: 'Uit', standby: 'Stand-by', running: 'Bezig', ready: 'Start later', finished: 'Klaar', unknown: 'Onbekend' };
const QUALITY = { measured: 'gemeten', reported: 'opgegeven door het apparaat', estimated: 'geschat' };

/** How a device without a connection could be linked, and how control could work later. See docs/devices.md. */
const LINK: Partial<Record<Kind, string>> = {
  tv: 'Via het thuisnetwerk, na toestemming op de tv', laptop: 'Niet nodig, het verbruik is klein', airfryer: 'Via een meetstekker die 16 A aankan',
  oldtv: 'Via een meetstekker, de tv zelf blijft van het netwerk',
  oven: 'Hangt af van het merk', other: 'Nog niet uitgezocht',
  washer: 'Via een meetstekker', dryer: 'Met een meter, kijk eerst in de handleiding of een stekker mag', computer: 'Via een meetstekker', mediaplayer: 'Via Home Assistant', heatpump: 'Via Home Assistant', boiler: 'Via Home Assistant'
};
const CONTROL: Partial<Record<Kind, string>> = {
  grid: 'Niet van toepassing, meet alleen', solar: 'Begrenzen is technisch mogelijk, eerst uitzoeken of het mag',
  heatpump: 'Temperatuur, via Daikin Onecta', boiler: 'Temperatuur, via Daikin Onecta', airco: 'Aan, uit en temperatuur', dishwasher: 'Starten, later starten en stoppen, via Home Connect',
  oven: 'Beter niet op afstand', other: 'Nog niet uitgezocht',
  washer: 'Kan niet, geen slim apparaat', dryer: 'Kan niet, geen slim apparaat', lights: 'Aan, uit en dimmen', tv: 'Uitzetten', oldtv: 'Nee, blijft van het netwerk', mediaplayer: 'Slaapstand, via Home Assistant',
  syncbox: 'Aan en uit', console: 'Slaapstand, na koppelen', computer: 'Beter niet, een stekker schakelt hem hard uit', laptop: 'Niet nodig', airfryer: 'Beter niet op afstand'
};

const HEATS = { always: 'Vanzelf, zodra het water afkoelt', schedule: 'Op vaste tijden', both: 'Op vaste tijden, en vanzelf als het water te ver afkoelt' };

const MODES = { heating: 'Verwarmt', cooling: 'Koelt', auto: 'Aan, automatisch', dry: 'Ontvochtigt', fanOnly: 'Ventileert' };

const COMMAND: Record<CommandStatus, string> = { requested: 'nog niet verstuurd', sent: 'verstuurd, nog niet bevestigd', confirmed: 'bevestigd door het apparaat', failed: 'niet gelukt', expired: 'verlopen' };

/** Used now and then: no answer is normal for these and does not mean that something is broken. */
const OCCASIONAL = new Set<Kind>(['airfryer', 'console', 'computer', 'laptop', 'tv', 'oldtv', 'mediaplayer', 'syncbox', 'washer', 'dryer', 'oven', 'other']);

/** Someone stopped the program from the screen less than an hour ago. The machine itself then says that it is finished. */
export const stopped = ({ control, seen }: Device) => control?.last?.action === 'stop' && !!control.last.washing && control.last.status === 'confirmed' && (seen ?? 0) - control.last.at < 3_600_000;

export function status(d: Device): string {
  const guess = d.recognise?.guess;
  if (d.recognise?.recording) return 'Neemt op';
  if (guess) return `${guess.likely ? 'Waarschijnlijk' : 'Misschien'} ${guess.busy ? 'bezig' : 'gedraaid'}`;
  if (d.own) return d.own.watts == null ? 'Nog niet gemeten' : d.recognise?.recordings ? 'Nu niet gezien' : 'Gemeten';
  if (d.availability === 'unlinked') return 'Niet gekoppeld';
  if (d.availability === 'offline') return d.problem ? 'Koppeling nakijken' : OCCASIONAL.has(d.kind) ? 'Waarschijnlijk uit' : 'Niet bereikbaar';
  const { report } = d;
  if (d.kind === 'solar' && report.upTo != null) return report.power ? `Rond ${clock(report.upTo)}` : 'Onbekend';
  if (d.kind === 'solar' && report.power) return report.power.value > 0 ? 'Leveren' : 'Geen zon';
  if (d.kind === 'grid' && report.power) return report.power.value < 0 ? 'Teruglevering' : 'Afname';
  if ((d.kind === 'boiler' || d.kind === 'heatpump') && report.temperature != null) return degrees(report.temperature);
  if (d.kind === 'lights' && report.rooms) { const lit = report.rooms.filter((r) => r.on).length; return lit ? `${lit} ${lit === 1 ? 'kamer' : 'kamers'} aan` : 'Uit'; }
  if (report.program && report.activity !== 'ready') return `Bezig met ${report.program}`;
  if (d.kind === 'dishwasher' && report.activity === 'on') return 'Staat klaar';
  if (report.activity === 'finished' && stopped(d)) return 'Gestopt';
  if (report.mode) return MODES[report.mode];
  if (report.activity) return ACTIVITY[report.activity];
  // a metering plug only knows the power, so conclude no more than that
  return report.power ? (report.power.value > 5 ? 'Verbruikt stroom' : 'Verbruikt niets') : 'Onbekend';
}

export function power(d: Device): string {
  const p = d.report.power;
  // what it takes when it is on is not what it takes now, except for something small that is most likely always on
  if (!p && d.own) return d.own.watts == null || recognisable(d.own.watts) || d.recognise?.recording ? '' : about(d.own.watts);
  return !p ? 'onbekend' : `${p.quality === 'estimated' ? '± ' : ''}${watts(Math.abs(p.value))}`;
}

export function details(d: Device, state: State): [string, string][] {
  const { report } = d, out: [string, string][] = [], add = (label: string, value: string | null | undefined | false) => { if (value) out.push([label, value]); };
  const advice = state.plan.advice.find((a) => a.id === (d.kind === 'dishwasher' || d.kind === 'boiler' ? d.kind : d.id));
  add('Nu', report.upTo == null && status(d));
  add('Begonnen', d.recognise?.guess && `Rond ${clock(d.recognise.guess.since)}, geschat uit de meter`);
  // an estimate is not known to the minute
  add('Klaar', d.recognise?.guess?.busy && d.recognise.guess.ends != null && `Rond ${clock(Math.round(d.recognise.guess.ends / QUARTER) * QUARTER)}, geschat`);
  add('Let op', d.problem ?? (d.kind === 'solar' && report.upTo != null && !report.power ? `SolarEdge heeft sinds ${clock(report.upTo)} niets van de panelen gehoord` : report.activity === 'offline' && 'Daikin heeft geen verbinding met deze airco. Kijk of hij stroom en wifi heeft'));
  add('Verbruikt nu', d.kind !== 'solar' && d.kind !== 'grid' && report.power && `${power(d)}, ${QUALITY[report.power.quality]}`);
  if (d.kind === 'solar' && report.upTo != null) add('Leverde', report.power && `Gemiddeld ${power(d)} van ${clock(report.upTo - QUARTER)} tot ${clock(report.upTo)}`);
  else add(d.kind === 'solar' ? 'Levert nu' : 'Op de meter', (d.kind === 'solar' || d.kind === 'grid') && report.power && `${power(d)}, ${QUALITY[report.power.quality]}`);
  add('Vandaag opgewekt', report.today != null && `${report.today.toFixed(1).replace('.', ',')} kWh${report.upTo != null ? ` tot ${clock(report.upTo)}` : ''}`);
  add('Verbruik in huis', d.kind === 'grid' && d.availability === 'live' && (state.use == null ? `Onbekend, want de opbrengst van de zonnepanelen ${state.devices.some((x) => x.kind === 'solar' && x.report.upTo != null) ? 'komt later' : 'ontbreekt'}` : watts(state.use)));
  add(d.kind === 'boiler' ? 'Water gemeten' : 'Binnen gemeten', report.temperature != null && degrees(report.temperature));
  add('Binnen gemeten', d.kind === 'heatpump' && d.via === 'Daikin Onecta' && d.availability === 'live' && report.temperature == null && 'Daikin geeft de kamertemperatuur niet door');
  add('Ingesteld', report.target != null && degrees(report.target));
  add('Warmt op', d.kind === 'boiler' && (report.activity === 'off' && d.via === 'Daikin Onecta' ? 'Nee, warm water staat uit' : report.heats && HEATS[report.heats]));
  add('Start vanzelf', report.startsAt != null && moment(report.startsAt, state.now));
  add(report.activity === 'ready' ? 'Duurt' : 'Nog bezig', report.minutesLeft != null && `${report.minutesLeft} minuten`);
  if (advice && !(d.recognise?.guess?.likely && d.recognise.guess.busy)) {
    const tip = state.plan.tips.find((t) => t.id === advice.id);
    // the start button itself offers the cheaper moment, for the program that was chosen
    if (!d.control?.start) add('Advies', tip ? `Goedkoopst ${at(tip.at, state.now)}, scheelt ${euro(tip.gain)}. Nu kan ook` : advice.wait && advice.bestAt != null ? `Wacht tot ${moment(advice.bestAt, state.now)}, scheelt ${euro(advice.gain)}` : advice.gain >= 0.005 ? `Kan nu, wachten scheelt ${euro(advice.gain)}` : 'Kan nu');
    add(d.kind === 'boiler' ? 'Kosten als je nu opwarmt' : 'Kosten als je nu start', advice.costNow < -0.004 ? `Levert ${euro(-advice.costNow)} op` : euro(advice.costNow));
  }
  add('Advies', d.kind === 'boiler' && d.availability === 'live' && report.temperature != null && report.target != null && report.target - report.temperature < COOLED && 'Water is nog warm, opwarmen hoeft niet');
  // what was agreed stands above this already
  if (d.kind === 'heatpump' && state.heating && !state.heating.answer) {
    const { warm, rest } = state.heating, both = [warm && `${period(warm, state.now)} een halve graad warmer`, rest && `${period(rest, state.now)} een halve graad koeler`].filter((s) => s != null);
    add('Advies', capital(both.join(', ')));
  }
  if (d.kind === 'airco' && !d.control) {
    add('Ventilator', report.fan && fanName(report.fan.now));
    add('Luchtzuivering', report.activity === 'on' && report.purifies != null && (report.purifies ? 'Aan' : 'Uit'));
  }
  add('Legionellacyclus', d.kind === 'boiler' && 'Regelt de warmtepomp zelf. WattF verandert daar niets aan');
  // nothing to link or to operate: it is only a name with a measurement
  if (d.own) return out;
  add(d.availability === 'unlinked' ? 'Koppelen kan' : 'Gelezen via', d.availability === 'unlinked' ? LINK[d.kind] ?? 'Via Home Assistant' : `${d.via}${d.simulated ? ', nagebootst' : ''}`);
  add('Verbruik per maand', d.monthsSince !== undefined && d.availability === 'live' && (d.monthsSince ? `Bewaard vanaf ${monthName(d.monthsSince)}` : 'Daikin meldt het niet'));
  add('Laatst gelezen', d.availability !== 'live' && d.availability !== 'unlinked' && (d.seen ? clock(d.seen) : 'Nog niet gelukt'));
  if (d.control?.start) add('Bedienen', 'Start en stopt alleen als iemand het hier bevestigt');
  else if (d.kind === 'dishwasher' && !d.control && d.via === 'Home Connect' && !d.simulated) add('Bedienen', 'Starten staat uit. Aanzetten kan op je Mac met npm run meter -- vaatwasser');
  else if (d.control && d.kind === 'lights') add('Bedienen', 'Alleen als iemand hier op een lamp tikt');
  else if (d.control && (d.kind === 'airco' || d.kind === 'heatpump' || d.kind === 'boiler')) {
    const { last } = d.control;
    if (report.adjustable === false) add('Bedienen', 'Kan nu niet, Daikin laat de temperatuur niet wijzigen');
    add('Laatste opdracht', last && `${last.fan != null ? `Ventilator ${fanName(last.fan).toLowerCase()}` : last.purify != null ? `Luchtzuivering ${last.purify ? 'aan' : 'uit'}` : last.action === 'set' ? degrees(last.value!) : last.action === 'on' ? 'Aan' : 'Uit'} om ${clock(last.at)}, ${COMMAND[last.status]}`);
  } else if (d.control && d.kind === 'tv') {
    const { last } = d.control;
    add('Bedienen', 'Uitzetten, alleen als iemand hier tikt');
    add('Laatste opdracht', last && `Uitzetten om ${clock(last.at)}, ${COMMAND[last.status]}${last.reason ? `. ${last.reason}` : ''}`);
  } else if (d.control) {
    const { last } = d.control;
    add('WattF mag starten', 'Ja, nadat jij op Start op afstand drukt. Zelf starten kan altijd');
    add('Laatste opdracht', last && `Starten ${at(last.start, state.now)}, ${COMMAND[last.status]}${last.reason ? `. ${last.reason}` : ''}`);
  } else add('Later bedienen', report.adjustable === false ? 'Kan nu niet, Daikin laat de temperatuur niet wijzigen' : state.climate && d.via === 'Daikin Onecta' ? `${CONTROL[d.kind]!.replace(', via Daikin Onecta', '')}. Zet het aan bij Instellingen` : CONTROL[d.kind]);
  return out;
}
