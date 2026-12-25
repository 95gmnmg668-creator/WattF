import { useEffect } from 'react';
import { clock } from '../../shared/format.ts';
import type { State } from '../../shared/types.ts';
import { Picture, skyNow } from './Heavens.tsx';
import { SKY, weatherIn } from './hour.ts';

const Icon = ({ path }: { path: string }) => <svg aria-hidden="true" viewBox="0 0 24 24"><path d={path} /></svg>;
/** Without a minus in front of a zero. */
const round = (temperature: number) => `${Math.round(temperature) || 0}°`.replace('-', '−');

/** Always there, so that you can always get to the weather and the sky. */
export function WeatherSign({ state: { weather }, open }: { state: State; open: () => void }) {
  const now = weather && weatherIn(weather);
  return <button type="button" className="weather-sign" aria-label={now ? `Weer: ${round(weather.temperature)}, ${now.word}` : 'Weer en hemel'} onClick={open}><Icon path={now?.icon ?? SKY.cloud} />{now && <small>{round(weather.temperature)}</small>}</button>;
}

const IDLE = 60_000;

/** The weather of now and the hours to come, with the way to the sky. */
export function Weather({ state, close, sky }: { state: State; close: () => void; sky: () => void }) {
  const { weather, outlook, now } = state, later = outlook.filter((w) => w.start > now), hours = [1, 3, 5, 7, 9].flatMap((i) => later[i] ?? []), above = skyNow(state);
  // the screen on the wall goes back to the costs by itself
  useEffect(() => { const timer = setTimeout(close, IDLE); return () => clearTimeout(timer); }, [close]);
  return (
    <section className="advice ask weather" aria-label="Weer">
      <header>Buiten<button type="button" className="close" aria-label="Sluiten" onClick={close}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
      {weather ? <div><h1>{round(weather.temperature)}, {weatherIn(weather).word}</h1><p className="gain">Wind {Math.round(weather.wind)} km per uur</p></div> : <p>Het weer is nu niet op te halen.</p>}
      <button type="button" className="to-sky" onClick={sky}><Picture heavens={above} size={2} />Bekijk de hemel<svg aria-hidden="true" viewBox="0 0 10 16"><path d="M2 2l6 6-6 6" /></svg></button>
      {hours.length > 0 && <ul>{hours.map((w) => <li key={w.start} aria-label={`${clock(w.start)}, ${round(w.temperature)}, ${weatherIn(w).word}`}><span>{clock(w.start)}</span><Icon path={weatherIn(w).icon} /><strong>{round(w.temperature)}</strong></li>)}</ul>}
    </section>
  );
}
