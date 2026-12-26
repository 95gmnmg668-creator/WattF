import { useEffect, useRef, useState } from 'react';
import type { LogbookWeek } from '../../shared/types.ts';
import { logbook } from './source.ts';

const short = new Intl.DateTimeFormat('nl-NL', { weekday: 'short', timeZone: 'Europe/Amsterdam' }), full = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', timeZone: 'Europe/Amsterdam' });
/** The middle of the day, so that it is the same day on every clock. */
const noon = (day: number) => day + 12 * 3_600_000;

/** What went wrong this week, what stands out, and a copy for Claude. */
export function Logbook({ close }: { close: () => void }) {
  const [week, setWeek] = useState<LogbookWeek | 'silent' | null>(null), [copied, setCopied] = useState<boolean | null>(null), box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { let gone = false; void logbook().then((w) => { if (!gone) setWeek(w ?? 'silent'); }); return () => { gone = true; }; }, []);
  const copy = () => {
    const field = box.current!;
    field.focus({ preventScroll: true });
    field.setSelectionRange(0, field.value.length);
    // the newer way to copy only exists on https
    setCopied(document.execCommand('copy'));
    field.blur();
  };
  return (
    <div className="recap logbook">
      <header>
        <button type="button" aria-label="Terug naar Instellingen" onClick={close}><svg viewBox="0 0 10 16" aria-hidden="true"><path d="M8 2L2 8l6 6" /></svg>Logboek</button>
      </header>
      {week && week !== 'silent' ? (
        <>
          <section className="day" aria-label="De laatste zeven dagen">
            <div className="week" aria-hidden="true"><span>Laatste 7 dagen</span>{week.days.map((d) => <span key={d}>{short.format(noon(d)).slice(0, 2)}</span>)}</div>
            <ul>
              {week.rows.map(({ name, how, days }) => {
                const bad = week.days.filter((_, i) => days[i]).map((d) => full.format(noon(d)));
                return (
                  <li key={name}><div>
                    <b>{name}</b><span>{how}{bad.length > 0 && <span className="unseen">, op {bad.join(', ')}</span>}</span>
                    {days.map((d, i) => <i key={i} style={{ gridColumn: i + 2 }} className={d ? 'bad' : d === null ? 'none' : undefined} />)}
                  </div></li>
                );
              })}
            </ul>
          </section>
          <div className="side">
            <section className="lesson">
              <h1>{week.title}</h1>
              {week.text && <p>{week.text}</p>}
              <div><h2>Verbeteringen zoeken</h2><p>Plak het logboek bij Claude. Er staan geen namen, adressen of verbruik in, wel wanneer iemand iets bediende.</p></div>
              <div className="link"><button type="button" onClick={copy}>{copied ? 'Gekopieerd' : 'Kopieer voor Claude'}</button></div>
              {copied === false && <p role="alert">Kopiëren lukt op dit toestel niet.</p>}
              <textarea ref={box} className="unseen" readOnly tabIndex={-1} aria-hidden="true" value={week.copy} />
            </section>
          </div>
        </>
      ) : <p className="loading">{week ? 'WattF antwoordt niet.' : 'Even laden'}</p>}
    </div>
  );
}
