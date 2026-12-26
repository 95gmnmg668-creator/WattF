import { clock, energy, euro } from '../../shared/format.ts';
import type { Compared, Recap as Day } from '../../shared/types.ts';

/** With solar panels a day can bring in money. */
export const paid = (total: number, measured: boolean) => `${measured ? '' : '±\u00a0'}${euro(Math.abs(total))}${total < -0.004 ? ' verdiend' : ''}`;

/** Keeps the sign and the amount on one line. */
const about = (cost: number) => `±\u00a0${euro(cost)}`;

/** Today so far next to yesterday up to the same time. */
function Compare({ now, compared: { today, yesterday, fedBack, measured, text } }: { now: number; compared: Compared }) {
  const most = Math.max(0.01, today.kwh, yesterday.kwh);
  return (
    <section className="compare" aria-label="Vandaag tegenover gisteren">
      <h2>Tot {clock(now)}, op beide dagen</h2>
      <ul>
        {[{ name: 'Vandaag', ...today }, { name: 'Gisteren', ...yesterday }].map(({ name, kwh, cost }, i) => <li key={name} className={i ? undefined : 'now-row'}><b>{name}</b><span>{energy(kwh)}</span><em>{measured ? '' : '±\u00a0'}{euro(cost)}</em><i style={{ width: `${(Math.max(0, kwh) / most) * 100}%` }} /></li>)}
      </ul>
      <p>{text}</p>
      {fedBack && <p className="small">Wat je teruglevert is van het bedrag af.</p>}
    </section>
  );
}

/** What yesterday cost, what took most of it, and what to do with that today. */
export function Recap({ recap, now, close }: { recap: Day; now: number; close: () => void }) {
  const { rows, sun, rest, measured, title, text, tip, long, partial, compared } = recap;
  const most = Math.max(0.01, rest?.cost ?? 0, ...rows.map((r) => r.cost)), bar = (n: number) => ({ width: `${Math.max(0, n / most) * 100}%` });
  return (
    <div className="recap">
      <header>
        <button type="button" aria-label="Terug naar Nu" onClick={close}><svg viewBox="0 0 10 16" aria-hidden="true"><path d="M8 2L2 8l6 6" /></svg>{compared ? 'Vandaag en gisteren' : 'Gisteren'}</button>
      </header>
      <section className="day" aria-label="Wat gisteren kostte">
        <p className="sum"><strong>{paid(recap.total, measured)}</strong>{compared && <span>gisteren, de hele dag</span>}</p>
        <ul>
          {rows.map((r) => <li key={r.id} className={r.top ? 'top' : undefined}><b>{r.name}</b><span>{r.how}</span><em>{about(r.cost)}</em><i style={bar(r.cost)} /></li>)}
          {rest && <li className="rest"><b>{rest.name}</b><span>niet te zien</span><em>{about(rest.cost)}</em><i style={bar(rest.cost)} /></li>}
          {sun != null && <li className="sunny"><b>Je zon</b><span>scheelde</span><em>{euro(sun)}</em></li>}
        </ul>
        <p className="how">{measured ? 'Het totaal is gemeten, ± is geschat.' : 'Ik heb een deel van de dag gemist, dus alles is geschat.'}{rest && ' Overig is wat ik niet apart zie, zoals een pc of koelkast.'}{partial && ' Lampen en tv volg ik alleen als er een scherm openstaat.'}</p>
      </section>
      <div className="side">
        {compared === 'missed' ? <section className="compare"><p className="small">Vandaag met gisteren vergelijken lukt niet, want ik heb een stuk van de meter gemist.</p></section> : compared && <Compare now={now} compared={compared} />}
        <section className="lesson">
          <h1>{title}</h1>
          {text && <p>{text}</p>}
          {tip && <div><h2>Tip voor vandaag</h2><p>{tip}</p></div>}
          {long && <div><h2>Lang aan</h2><p>{long}</p></div>}
        </section>
      </div>
    </div>
  );
}
