import { useState, type PointerEvent } from 'react';
import { clock } from '../../shared/format.ts';
import type { Recognition, Recording, Trace } from '../../shared/types.ts';
import type { Learn } from './api.ts';

const MINUTE = 60_000;
/** Whole watts, because this is the one place where someone wants to see them. */
export const watts = (n: number, round = 1) => `${new Intl.NumberFormat('nl-NL').format(Math.round(n / round) * round)} W`;

const RESULT = {
  learned: 'Opgenomen. Vanaf nu probeert WattF hem te herkennen.',
  mixed: 'Opgenomen, maar in het begin ging er nog iets groots aan. Neem liever nog een beurt op.',
  measured: 'Te kort aan om te leren herkennen.',
  nothing: 'Er was te weinig te zien op de meter. Er is niets bewaard.'
};

function stageText({ stage, begun, freeAt, doubt }: Recording, name: string, now: number): { title: string; text: string } {
  if (begun == null || freeAt == null) return { title: `Zet de ${name} nu aan`, text: 'WattF ziet vanzelf wanneer hij begint.' };
  if (doubt) return { title: 'Er ging nog iets groots aan', text: `WattF weet niet zeker wat de ${name} is. Begin liever opnieuw.` };
  const left = Math.max(1, Math.ceil((freeAt - now) / MINUTE));
  if (stage === 'alone') return { title: 'WattF ziet hem', text: `Zet nog ${left} ${left === 1 ? 'minuut' : 'minuten'} niets anders groots aan.` };
  if (stage === 'free') return { title: 'Alles mag weer aan', text: `De ${name} loopt sinds ${clock(begun)}. WattF kijkt verder mee.` };
  return { title: 'Genoeg gezien', text: 'Je kunt stoppen. Laat je het zo, dan stopt WattF vanzelf.' };
}

/** Learns an appliance from one run, and shows meanwhile what the meter sees. */
export function Learning({ name, now, known, act }: { name: string; now: number; known: Recognition; act: (action: Learn) => void }) {
  const { recording, recordings, result, last } = known, [asking, ask] = useState(false);
  if (!recording) return (
    <div className="learning">
      <p role="status">{result ? RESULT[result] : recordings ? `WattF herkent de ${name} aan ${recordings === 1 ? 'één opname' : `${recordings} opnames`}. Het blijft een schatting.` : `WattF kan de ${name} leren herkennen. Zet hem aan na je tik en laat andere grote apparaten de eerste 7 minuten uit.`}</p>
      {last && <Meter trace={last} label={`${name} verwarmt`} />}
      <button type="button" onClick={() => act('start')}>{recordings ? 'Neem nog een beurt op' : 'Neem een beurt op'}</button>
      {recordings > 0 && <button type="button" className="second" onClick={() => act('forget')}>Vergeet de opnames</button>}
    </div>
  );
  const { stage, heating, line } = recording, { title, text } = stageText(recording, name, now);
  return (
    <div className="learning">
      <div role="status"><h2><i aria-hidden="true" />{title}</h2><p>{text}</p></div>
      <p className="figures">
        <span><strong>{line.length ? watts(line.at(-1)!.watts) : 'Even wachten'}</strong>hele huis nu</span>
        {recording.watts != null && <span><strong>± {watts(recording.watts, 50)}</strong>{heating ? `${name} nu` : `${name}, nu even uit`}</span>}
      </p>
      <Meter trace={recording} label={`${name} verwarmt`} />
      {asking ? <>
        <p>Is de {name} zelf ook klaar?</p>
        <div className="choices"><button type="button" onClick={() => act('finish')}>Ja, klaar</button><button type="button" onClick={() => act('stop')}>Nee, hij draait nog</button></div>
      </> : (
        <div className="choices">
          {stage === 'enough' && <button type="button" onClick={() => (heating ? act('stop') : ask(true))}>Stop en bewaar</button>}
          <button type="button" className="second" onClick={() => act('cancel')}>Stop zonder bewaren</button>
        </div>
      )}
    </div>
  );
}

const WIDE = 600, HIGH = 150;

/** The whole house in watts, with the part in which the appliance was heating filled in. */
export function Meter({ trace: { line, heats }, label }: { trace: Trace; /** What the filled part is. */ label: string }) {
  const [touched, touch] = useState<number | null>(null);
  if (line.length < 2) return null;
  const from = line[0]!.at, to = Math.max(line.at(-1)!.at, from + 5 * MINUTE), values = line.map((p) => p.watts), top = Math.max(100, ...values), low = Math.min(0, ...values);
  const x = (at: number) => ((at - from) / (to - from)) * WIDE, y = (w: number) => HIGH - ((w - low) / (top - low)) * HIGH;
  const path = (points: Trace['line']) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)} ${y(p.watts).toFixed(1)}`).join('');
  const near = touched == null ? null : line.reduce((a, b) => (Math.abs(b.at - touched) < Math.abs(a.at - touched) ? b : a));
  const move = (e: PointerEvent<HTMLElement>) => { const box = e.currentTarget.getBoundingClientRect(); touch(from + ((e.clientX - box.left) / box.width) * (to - from)); };
  return (
    <figure className="meter" aria-label={`Verbruik van het hele huis, hoogste ${watts(top)}`}>
      <figcaption><span>{near ? `${clock(near.at)}, ${watts(near.watts)}` : `Piek ${watts(top)}`}</span>{heats.length > 0 && <span className="key"><i aria-hidden="true" />{label}</span>}</figcaption>
      <div onPointerMove={move} onPointerDown={move} onPointerLeave={() => touch(null)}>
        <svg viewBox={`0 0 ${WIDE} ${HIGH}`} preserveAspectRatio="none" aria-hidden="true">
          {heats.map((h) => {
            const part = line.filter((p) => p.at >= h.from && p.at <= h.to);
            return part.length > 1 && <path key={h.from} className="heat" d={`${path(part)}L${x(part.at(-1)!.at)} ${y(0)}L${x(part[0]!.at)} ${y(0)}Z`} />;
          })}
          <path className="zero" d={`M0 ${y(0)}H${WIDE}`} />
          <path className="line" d={path(line)} />
          {near && <path className="zero" d={`M${x(near.at)} 0V${HIGH}`} />}
        </svg>
      </div>
      <p className="axis"><span style={{ left: 0 }}>{clock(from)}</span><span style={{ right: 0 }}>{clock(to)}</span></p>
    </figure>
  );
}
