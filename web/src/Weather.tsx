import { clock } from '../../shared/format.ts';
import { jacketLines } from '../../shared/jacket.ts';
import { showerNote, STEP, WET } from '../../shared/rain.ts';
import type { RainStep, State } from '../../shared/types.ts';
import { JACKET, SKY, weatherIn } from './hour.ts';
import { Panel } from './Panel.tsx';

const Icon = ({ path }: { path: string }) => <svg aria-hidden="true" viewBox="0 0 24 24"><path d={path} /></svg>;
/** Without a minus in front of a zero. */
const round = (temperature: number) => `${Math.round(temperature) || 0}°`.replace('-', '−');

/** Always there, so that you can always get to the weather. */
export function WeatherSign({ state: { weather }, open }: { state: State; open: () => void }) {
  const now = weather && weatherIn(weather);
  return <button type="button" className="weather-sign" aria-label={now ? `Weer: ${round(weather.temperature)}, ${now.word}` : 'Weer'} onClick={open}><Icon path={now?.icon ?? SKY.cloud} />{now && <small>{round(weather.temperature)}</small>}</button>;
}

/** From a tenth of a millimetre per hour to a cloudburst, so that light rain can be seen too. */
const height = (mm: number) => (mm < WET ? 0 : 12 + 88 * Math.min(1, Math.log10(mm / WET) / 2.3));

/** The next two hours in steps of five minutes. Buienradar asks to be named with a link. */
function Rain({ steps, state }: { steps: RainStep[]; state: State }) {
  const note = showerNote(steps, state.outlook, state.now), end = steps.at(-1)!.start + STEP, middle = steps[Math.floor(steps.length / 2)]!.start;
  return (
    <section className="showers">
      <p>{note ? note.text : `Droog tot ${clock(end)}`}</p>
      {note && <><div className="bars" aria-hidden="true">{steps.map((s) => <i key={s.start} style={{ height: `${height(s.mm)}%` }} />)}</div>
        <p className="times" aria-hidden="true"><span>nu</span><span>{clock(middle)}</span><span>{clock(end)}</span></p></>}
      <a href="https://www.buienradar.nl" target="_blank" rel="noreferrer">Bron: Buienradar.nl</a>
    </section>
  );
}

/** The weather of now and the hours to come. */
export function Weather({ state, close, jacket }: { state: State; close: () => void; /** Opens the advice about a jacket. */ jacket: () => void }) {
  const { weather, outlook, now } = state, later = outlook.filter((w) => w.start > now), hours = [1, 3, 5, 7, 9].flatMap((i) => later[i] ?? []);
  return (
    <Panel name="Weer" title="Buiten" close={close}>
      {weather ? <div><h1>{round(weather.temperature)}, {weatherIn(weather).word}</h1><p className="gain">Wind {Math.round(weather.wind)} km per uur</p></div> : <p>Het weer is nu niet op te halen.</p>}
      {state.rain && <Rain steps={state.rain} state={state} />}
      {hours.length > 0 && <ul>{hours.map((w) => <li key={w.start} aria-label={`${clock(w.start)}, ${round(w.temperature)}, ${weatherIn(w).word}`}><span>{clock(w.start)}</span><Icon path={weatherIn(w).icon} /><strong>{round(w.temperature)}</strong></li>)}</ul>}
      {state.jacket && <button type="button" className="to-sky" onClick={jacket}><Icon path={JACKET} />{state.jacket.tomorrow && 'Morgen: '}{jacketLines(state.jacket.people)[0]}<svg viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" /></svg></button>}
    </Panel>
  );
}
