import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Reply } from '../../shared/voice/answer.ts';
import { ask } from './source.ts';

const TRIES = ['Kan de was nu aan?', 'Wat kost het vandaag?', 'Hoe wordt het morgen?', 'Hoe kan het zuiniger?'];
/** The screen on the wall goes back to the clock by itself. */
const IDLE = 60_000;

const touch = () => matchMedia('(pointer: coarse)').matches;

/** Ask something in ordinary words. The microphone of the keyboard works in the field, also where a page may not listen itself. */
export function Ask({ open, refresh }: { open: (open: boolean) => void; refresh: () => void }) {
  const [text, setText] = useState(''), [turn, setTurn] = useState<{ said: string; reply: Reply } | null>(null), [failed, setFailed] = useState(false);
  const panel = useRef<HTMLElement>(null), field = useRef<HTMLInputElement>(null), number = useRef(0);

  // on a touch screen the keyboard would cover the examples
  useEffect(() => { if (!touch()) field.current?.focus(); }, []);
  useEffect(() => { panel.current?.scrollIntoView({ block: 'nearest' }); }, [turn]);
  useEffect(() => { const timer = setTimeout(() => open(false), IDLE); return () => clearTimeout(timer); }, [open, text, turn]);

  async function send(sentence: string) {
    const said = sentence.trim(), mine = ++number.current;
    if (!said) return;
    setText('');
    try {
      const reply = await ask(said, { why: turn?.reply.why ?? null, heating: turn?.reply.heating ?? null });
      if (mine !== number.current) return;
      setTurn({ said, reply });
      setFailed(false);
      // on a phone the keyboard covers the answer
      if (touch()) field.current?.blur();
      refresh();
    } catch { setFailed(true); }
  }

  const submit = (e: FormEvent) => { e.preventDefault(); void send(text); }, reply = turn?.reply;
  return (
    <section className="advice ask" ref={panel}>
      <header>Vraag iets<button type="button" className="close" aria-label="Sluiten" onClick={() => open(false)}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
      <form onSubmit={submit}>
        <input ref={field} value={text} maxLength={200} autoComplete="off" enterKeyHint="send" aria-label="Je vraag" placeholder="Bijv. melk niet vergeten" onChange={(e) => setText(e.target.value)} />
        <button type="submit">Vraag</button>
      </form>
      {failed && <p role="alert">WattF antwoordt nu niet.</p>}
      <div aria-live="polite" style={{ display: 'contents' }}>
        {turn && <p className="said">{turn.said}</p>}
        {reply && <h1 className={reply.say.length > 60 ? 'long' : undefined}>{reply.say}</h1>}
      </div>
      {reply?.heating && reply.consent == null && <div className="answer"><button type="button" onClick={() => void send('Ja')}>Ja</button><button type="button" onClick={() => void send('Nee')}>Nee</button></div>}
      <div className="tries">
        {reply?.why && <button type="button" onClick={() => void send('Waarom?')}>Waarom?</button>}
        {!turn && TRIES.map((t) => <button key={t} type="button" onClick={() => void send(t)}>{t}</button>)}
      </div>
    </section>
  );
}
