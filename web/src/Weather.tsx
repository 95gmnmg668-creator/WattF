import { clock } from '../../shared/format.ts';
import type { State } from '../../shared/types.ts';
import { SKY, weatherIn } from './hour.ts';
import { Panel } from './Panel.tsx';

const Icon = ({ path }: { path: string }) => <svg aria-hidden="true" viewBox="0 0 24 24"><path d={path} /></svg>;
/** Without a minus in front of a zero. */
const round = (temperature: number) => `${Math.round(temperature) || 0}°`.replace('-', '−');

/** Always there, so that you can always get to the weather. */
export function WeatherSign({ state: { weather }, open }: { state: State; open: () => void }) {
  const now = weather && weatherIn(weather);
  return <button type="button" className="weather-sign" aria-label={now ? `Weer: ${round(weather.temperature)}, ${now.word}` : 'Weer'} onClick={open}><Icon path={now?.icon ?? SKY.cloud} />{now && <small>{round(weather.temperature)}</small>}</button>;
}

/** The weather of now and the hours to come. */
export function Weather({ state, close }: { state: State; close: () => void }) {
  const { weather, outlook, now } = state, later = outlook.filter((w) => w.start > now), hours = [1, 3, 5, 7, 9].flatMap((i) => later[i] ?? []);
  return (
    <Panel name="Weer" title="Buiten" close={close}>
      {weather ? <div><h1>{round(weather.temperature)}, {weatherIn(weather).word}</h1><p className="gain">Wind {Math.round(weather.wind)} km per uur</p></div> : <p>Het weer is nu niet op te halen.</p>}
      {hours.length > 0 && <ul>{hours.map((w) => <li key={w.start} aria-label={`${clock(w.start)}, ${round(w.temperature)}, ${weatherIn(w).word}`}><span>{clock(w.start)}</span><Icon path={weatherIn(w).icon} /><strong>{round(w.temperature)}</strong></li>)}</ul>}
    </Panel>
  );
}
