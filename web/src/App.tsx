import { useState } from 'react';
import { useWattf } from './api.ts';
import { DemoBar } from './DemoBar.tsx';
import { Devices } from './Devices.tsx';
import { Now } from './Now.tsx';
import { Prices } from './Prices.tsx';
import { SettingsScreen } from './Settings.tsx';
import { Sky, lookOutside } from './Sky.tsx';

const SCREENS = [
  { id: 'nu', label: 'Nu', icon: 'M13 2 4 14h7l-1 8 9-12h-7z' },
  { id: 'apparaten', label: 'Apparaten', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { id: 'prijzen', label: 'Prijzen', icon: 'M5 20v-8M12 20V4M19 20v-5' },
  { id: 'instellingen', label: 'Instellingen', icon: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4v6M8 14v6' }
] as const;

export function App() {
  const { state, lost, change, example } = useWattf();
  const [screen, setScreen] = useState<(typeof SCREENS)[number]['id']>('nu');

  // the background shows the weather of the hour under someone's finger
  const [seen, setSeen] = useState<number | null>(null);
  const later = seen == null ? undefined : state?.outlook.find((w) => w.start === seen);
  const moment = state && (later ? { now: later.start, weather: later } : state);

  return (
    <div className={state?.demo ? 'stage demo' : 'stage'}>
      <main className={screen === 'nu' ? 'tablet dark' : 'tablet'} data-sky={moment && screen === 'nu' ? lookOutside(moment) : undefined}>
        {moment && screen === 'nu' && <><div className="backdrop" /><Sky moment={moment} /></>}
        <nav aria-label="Schermen">
          {SCREENS.map((s) => (
            <button key={s.id} type="button" aria-current={s.id === screen ? 'page' : undefined} onClick={() => setScreen(s.id)}>
              <svg aria-hidden="true" viewBox="0 0 24 24"><path d={s.icon} /></svg>{s.label}
            </button>
          ))}
        </nav>
        {lost && <p className="lost" role="alert">{state ? 'WattF antwoordt niet. Dit zijn oude gegevens.' : 'WattF antwoordt niet.'}</p>}
        {!state ? <p className="loading">{lost ? 'Ik blijf het proberen.' : 'Even laden'}</p>
          : screen === 'nu' ? <Now state={state} seen={seen} see={setSeen} />
          : screen === 'apparaten' ? <Devices state={state} change={change} />
          : screen === 'prijzen' ? <Prices state={state} />
          : <SettingsScreen state={state} change={change} example={example} />}
      </main>
      {state?.demo && <div className="below"><DemoBar state={state} example={example} /></div>}
    </div>
  );
}
