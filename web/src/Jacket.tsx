import { everybody, jacketLines, told, type Feel } from '../../shared/jacket.ts';
import { localDate } from '../../shared/time.ts';
import type { Settings, State } from '../../shared/types.ts';
import { Panel } from './Panel.tsx';

const FEELS: [Feel, string][] = [['cold', 'Te koud'], ['warm', 'Te warm']];

/** The advice per person. Tapping behind your own name is also how you say who you are. */
export function JacketPanel({ state: { jacket, settings, now }, close, change }: { state: State; close: () => void; change: (patch: Partial<Settings>) => Promise<void> }) {
  const wearers = everybody(settings.wearers), today = localDate(now), lines = jacket ? jacketLines(jacket.people) : [], differs = lines.length > 1 || lines[0]?.startsWith('Jas:');
  return (
    <Panel name="Jas" title={jacket?.tomorrow ? 'Jas voor morgen' : 'Jas'} close={close}>
      {jacket ? <div>{!differs && <h1>{lines[0]}.</h1>}<p className={differs ? undefined : 'gain'}>{jacket.people[0]!.text}</p></div> : <p>Het weer is nu niet op te halen.</p>}
      <p>Was het toch anders? Dan pas ik het advies aan.</p>
      <ul className="wearers">{wearers.map((w, i) => (
        <li key={i}>
          <strong>{w.name || 'Iedereen'}</strong>
          {FEELS.map(([feel, label]) => <button key={feel} type="button" aria-label={w.name ? `${w.name}: ${label.toLowerCase()}` : label} aria-pressed={w.told?.date === today && w.told.feel === feel} onClick={() => void change({ wearers: wearers.map((x, j) => (j === i ? told(x, feel, now) : x)) })}>{label}</button>)}
          {differs && <span>{jacket!.people[i]?.title}</span>}
        </li>
      ))}</ul>
    </Panel>
  );
}
