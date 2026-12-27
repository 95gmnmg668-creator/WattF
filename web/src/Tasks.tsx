import { dayStart } from '../../shared/bins.ts';
import { capital, dateLong } from '../../shared/format.ts';
import { fitting, type Tasks } from '../../shared/tasks.ts';
import { Panel } from './Panel.tsx';

type Tick = (id: number, done: boolean) => void;

function TaskButton({ id, text, done, tick }: { id: number; text: string; done: boolean; tick: Tick }) {
  return (
    <button type="button" className="task" aria-pressed={done} onClick={() => tick(id, !done)}>
      <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" />{done && <path d="M7.5 12.5l3 3 6-6.5" />}</svg><span>{text}</span>
    </button>
  );
}

/** One row among the messages. What does not fit is behind the last button. */
export function TaskRow({ tasks: { due }, tick, more }: { tasks: Tasks; tick: Tick; more: () => void }) {
  const fit = fitting(due.map((t) => t.text)), rest = due.length - fit;
  return (
    <div className="tasks" role="group" aria-label="Niet vergeten">
      <span>Niet vergeten</span>
      {due.slice(0, fit).map((t) => <TaskButton key={t.id} {...t} tick={tick} />)}
      {rest > 0 && <button type="button" className="task" aria-label={`Nog ${rest}`} onClick={more}>+{rest}</button>}
    </div>
  );
}

export function TaskPanel({ tasks: { due, later }, tick, close }: { tasks: Tasks; tick: Tick; close: () => void }) {
  return (
    <Panel name="Taken" title="Niet vergeten" close={close}>
      {!due.length && !later.length && <p>Alles is gedaan.</p>}
      <div className="all">
        {due.map((t) => <TaskButton key={t.id} {...t} tick={tick} />)}
        {later.map((t, i) => [t.from !== later[i - 1]?.from && <p key={t.from}>{capital(dateLong(dayStart(t.from!)))}</p>, <TaskButton key={t.id} {...t} tick={tick} />])}
      </div>
    </Panel>
  );
}
