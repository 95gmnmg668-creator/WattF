import { at, capital, clock, degrees, moment, period } from '../../shared/format.ts';
import type { State } from '../../shared/types.ts';
import { startOf } from './Tip.tsx';

const awake = ({ background }: State) => (background?.mac && !background.awake ? ' Je Mac moet dan wakker zijn.' : '');

/** The hours of the heating that someone agreed to and that are not over yet. null when nothing is planned. */
function heatPlan({ heating, shift, devices, now }: State) {
  if (!heating?.answer) return null;
  const { id, warm, rest } = heating, pump = devices.find((d) => d.kind === 'heatpump');
  const parts = [{ hours: warm, how: 'een halve graad warmer', short: '+0,5 °C' }, { hours: rest, how: 'een halve graad koeler', short: '−0,5 °C' }].flatMap(({ hours, how, short }) => (hours && now < hours.end ? [{ ...hours, how, short, late: now >= hours.start && !!shift && !shift.did.includes(hours.start) }] : []));
  return parts.length ? { id, device: pump?.id ?? null, off: !!shift && !pump?.control, reason: shift?.reason, parts } : null;
}

/** What WattF is going to do or does now, after a yes. One quiet line for each device, because nobody has to do anything any more. */
export function plannedOf(state: State): { device: string; name: string; text: string }[] {
  const { devices, boost, now } = state, heat = heatPlan(state), run = boost?.current, boiler = devices.find((d) => d.kind === 'boiler' && d.control), begun = startOf(state), lines: ReturnType<typeof plannedOf> = [];
  if (heat?.device) {
    const { start, end, short, late } = heat.parts[0]!;
    lines.push({ device: heat.device, name: 'Verwarming', text: heat.off ? 'nu niet, bedienen staat uit' : late ? `${short} is nog niet gelukt` : now >= start ? `nu ${short} tot ${clock(end)}` : `${moment(start, now)}\u00a0tot\u00a0${clock(end)}\u00a0${short.replace(' ', '\u00a0')}` });
  }
  if (run && boiler && !run.stopping && (run.state === 'planned' || run.state === 'heating')) lines.push({ device: boiler.id, name: 'Boiler', text: run.state === 'heating' || run.at <= now ? `verwarmt nu tot ${degrees(run.aim)}` : `${at(run.at, now)} extra tot ${degrees(run.aim)}` });
  if (begun?.waits) lines.push({ device: begun.device.id, name: 'Vaatwasser', text: `start ${at(begun.device.report.startsAt!, now)}` });
  return lines;
}

/** On the screen Nu. A tap opens the device, where it can be called off. */
export function Planned({ state, open }: { state: State; open: (device: string) => void }) {
  const lines = plannedOf(state);
  if (!lines.length) return null;
  return (
    <ul className="planned" aria-label="Gepland">
      {lines.map((l) => <li key={l.device}><button type="button" onClick={() => open(l.device)}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2" /></svg><span><strong>{l.name}</strong> {l.text}</span><svg className="to" aria-hidden="true" viewBox="0 0 10 16"><path d="M2 2l6 6-6 6" /></svg></button></li>)}
    </ul>
  );
}

/** What was agreed about the heating, with the way back. */
export function HeatPlan({ state, cancel }: { state: State; cancel: (id: string) => void }) {
  const heat = heatPlan(state);
  if (!heat) return null;
  const { parts: [first, second], reason } = heat;
  return (
    <div className="climate">
      <strong>{state.now >= first!.start && !first!.late ? `Tot ${clock(first!.end)} ${first!.how}` : capital(`${period(first!, state.now)} ${first!.how}`)}</strong>
      {second && <p>{capital(period(second, state.now))} {second.how}.</p>}
      {heat.off ? <p role="alert">Daikin bedienen staat uit, dus nu gebeurt er niets.</p> : first!.late ? <p role="alert">Dat is nog niet gelukt.{reason && ` ${reason}.`}</p> : <p role="status">Daarna gaat de thermostaat terug naar {degrees(state.heating!.target)}.{awake(state)}</p>}
      <div className="sure"><button type="button" className="second" onClick={() => cancel(heat.id)}>Zeg af</button></div>
    </div>
  );
}
