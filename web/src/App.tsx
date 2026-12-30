import { useCallback, useState, type CSSProperties } from 'react';
import { useWattf } from './api.ts';
import { daylightColors } from './daylight.ts';
import { DemoBar } from './DemoBar.tsx';
import { Devices } from './Devices.tsx';
import { Enter } from './Enter.tsx';
import { NewYear } from './NewYear.tsx';
import { Now } from './Now.tsx';
import { Prices } from './Prices.tsx';
import { Recap } from './Recap.tsx';
import { Rest } from './Rest.tsx';
import { SettingsScreen } from './Settings.tsx';
import { Sky, lookOutside, momentAt } from './Sky.tsx';
import { useBell } from './bell.ts';
import { useNewYear } from './useNewYear.ts';
import { useRest } from './useRest.ts';

const SCREENS = [
  { id: 'nu', label: 'Nu', icon: 'M13 2 4 14h7l-1 8 9-12h-7z' },
  { id: 'apparaten', label: 'Apparaten', icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' },
  { id: 'prijzen', label: 'Prijzen', icon: 'M5 20v-8M12 20V4M19 20v-5' },
  { id: 'instellingen', label: 'Instellingen', icon: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4v6M8 14v6' }
] as const;

export function App() {
  const { state, lost, locked, time, change, example, answer, dishes, binsOut, binsIn, task, point, learn, appliance, lamp, look, scene, climate, boost, tvOff, leave, refresh } = useWattf();
  const [screen, setScreen] = useState<(typeof SCREENS)[number]['id']>('nu'), [device, open] = useState<string | null>(null);
  const { guarded, guard, resting, wake } = useRest();
  // another tap on Instellingen goes back to its start
  const [again, setAgain] = useState(0);
  const [back, setBack] = useState(false), recap = back && screen === 'nu' ? state?.recap : null, sky = screen === 'nu' && !recap;
  // whatever is on the screen, it counts down; another screen can still be chosen
  const newYear = useNewYear(time, useCallback(() => { wake(); setScreen('nu'); setBack(false); }, [wake]));
  // a sound needs a reason on the screen, but nobody loses what they were typing
  useBell(state, useCallback(() => { wake(); setBack(false); setScreen((s) => (s === 'instellingen' ? s : 'nu')); }, [wake]));
  const recording = state?.devices.find((d) => d.recognise?.recording);

  // the background shows the weather of the hour under someone's finger
  const [seen, setSeen] = useState<number | null>(null);
  const moment = state && momentAt(state, seen);

  if (locked) return <Enter done={refresh} />;
  const black = resting && state;
  return (<>
    {black && <Rest state={state} lost={lost} wake={wake} />}
    <div className={state?.demo ? 'stage demo' : 'stage'} inert={!!black} style={black ? { visibility: 'hidden' } : undefined}>
      <main className={sky ? 'tablet dark' : state?.settings.look === 'light' ? 'tablet' : 'tablet night'} data-sky={moment && sky ? lookOutside(moment) : undefined} style={moment && sky ? daylightColors(moment) as CSSProperties : undefined}>
        {moment && sky && <Sky moment={moment} />}
        <nav aria-label="Schermen">
          {SCREENS.map((s) => (
            <button key={s.id} type="button" aria-current={s.id === screen ? 'page' : undefined} onClick={() => { if (s.id !== screen) open(null); else setAgain(again + 1); setScreen(s.id); setBack(false); }}>
              <svg aria-hidden="true" viewBox="0 0 24 24"><path d={s.icon} /></svg>{s.label}
            </button>
          ))}
          {recording && <button type="button" className="recording" aria-label={recording.own ? `WattF meet: ${recording.name}` : `WattF neemt de ${recording.name.toLowerCase()} op`} onClick={() => { setScreen('apparaten'); open(recording.id); }}><i aria-hidden="true" />Neemt op</button>}
        </nav>
        {lost && <p className="lost" role="alert">{state ? 'WattF antwoordt niet. Dit zijn oude gegevens.' : 'WattF antwoordt niet.'}</p>}
        {!state ? <p className="loading">{lost ? 'Ik blijf het proberen.' : 'Even laden'}</p>
          : recap ? <Recap recap={recap} close={() => setBack(false)} />
          : screen === 'nu' && newYear ? <NewYear state={state} {...newYear} />
          : screen === 'nu' ? <Now state={state} seen={seen} see={setSeen} answer={answer} boost={boost} dishes={dishes} binsOut={binsOut} binsIn={binsIn} task={task} point={point} leave={leave} lamp={lamp} climate={climate} open={(id) => { setScreen('apparaten'); open(id); }} lookBack={() => setBack(true)} refresh={refresh} change={change} />
          : screen === 'apparaten' ? <Devices state={state} id={device} open={open} change={change} learn={learn} appliance={appliance} lamp={lamp} shine={look} theme={scene} climate={climate} boost={boost} answer={answer} tvOff={tvOff} dishes={dishes} point={point} refresh={refresh} />
          : screen === 'prijzen' ? <Prices state={state} />
          : <SettingsScreen key={again} state={state} change={change} example={example} refresh={refresh} guarded={guarded} guard={guard} />}
      </main>
      {state?.demo && <div className="below"><DemoBar state={state} example={example} /></div>}
    </div>
  </>);
}
