import { euro } from '../../shared/format.ts';

/** Ontwerp met verzonnen gegevens: nog niets hiervan komt uit de meter. */
const DAY = {
  total: 6.84,
  title: 'De droger had het druk.',
  rows: [
    { name: 'Verwarming', how: '9 kWh', cost: 2.45 },
    { name: 'Droger', how: '2 beurten', cost: 1.31, top: true },
    { name: 'Boiler', how: '1 keer', cost: 0.72 },
    { name: 'Vaatwasser', how: '1 beurt', cost: 0.38 },
    { name: 'Tv', how: '7 uur aan', cost: 0.24 },
    { name: 'Lampen', how: '11 uur aan', cost: 0.2 }
  ],
  rest: 1.54
};

export function Recap({ close }: { close: () => void }) {
  const most = Math.max(DAY.rest, ...DAY.rows.map((r) => r.cost)), bar = (n: number) => ({ width: `${(n / most) * 100}%` });
  return (
    <div className="recap">
      <header>
        <button type="button" aria-label="Terug naar Nu" onClick={close}><svg viewBox="0 0 10 16" aria-hidden="true"><path d="M8 2L2 8l6 6" /></svg>Gisteren</button>
      </header>
      <section className="day">
        <p className="sum"><strong>{euro(DAY.total)}</strong></p>
        <ul>
          {DAY.rows.map((r) => <li key={r.name} className={r.top ? 'top' : undefined}><b>{r.name}</b><span>{r.how}</span><em>±&nbsp;{euro(r.cost)}</em><i style={bar(r.cost)} /></li>)}
          <li className="rest"><b>Overig</b><span>niet te zien</span><em>±&nbsp;{euro(DAY.rest)}</em><i style={bar(DAY.rest)} /></li>
        </ul>
        <p className="how">Het totaal is gemeten, ± is geschat. De pc zit in Overig.</p>
      </section>
      <section className="lesson">
        <h1>{DAY.title}</h1>
        <p>Twee beurten, allebei in de dure avond.</p>
        <div><h2>Tip voor vandaag</h2><p>Droog na 13:00. Dat scheelt ±&nbsp;€0,40 per beurt.</p></div>
        <div><h2>Lang aan</h2><p>De lampen in de woonkamer, 11&nbsp;uur. Een vuurtoren doet het met minder.</p></div>
      </section>
    </div>
  );
}
