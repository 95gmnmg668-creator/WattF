import { useEffect, useRef, useState, type FormEvent } from 'react';
import { clock, euro } from '../../shared/format.ts';
import { HOUR, startOfDay } from '../../shared/time.ts';
import type { State } from '../../shared/types.ts';
import type { Favourites } from '../../shared/voice/programs.ts';
import type { Reply } from '../../shared/voice/answer.ts';
import { parseMeaning, question } from '../../shared/voice/meaning.ts';
import { Choice } from '../../web/src/Choice.tsx';
import { ask, request } from '../source.ts';
import { measure, TRIALS, type Outcome } from './measure.ts';
import { borrow, type Dictation, type Sample, type Speech } from './claude.ts';

const DAYS = [{ value: 'gewoon', label: 'Gewone dag' }, { value: 'mist', label: 'Koud en mistig' }, { value: 'zon', label: 'Veel zon' }];
const SENTENCES = ['Alle lichten uit', 'Zorg dat het een beetje zuinig is', 'Zorg voor balans in huis', 'Wat moet ik doen om een beetje zuinig te leven vandaag?', 'Hoe zien de voorspellingen eruit?', 'Wat is handig om in te stellen?', 'Op dure dagen altijd zo zuinig mogelijk', 'Kan de was nu aan?', 'Wat kost het nu?'];

interface Turn { heard: string; reply: Reply; guessed: boolean }

/** Runs the sentences that the fixed rules miss past Claude, so its help is measured instead of assumed. */
function Measure({ sample }: { sample: Sample }) {
  const [done, setDone] = useState<Outcome[]>([]), [state, setState] = useState<'idle' | 'busy' | 'stopped' | 'ready'>('idle');
  const start = async () => {
    setDone([]); setState('busy');
    const complete = await measure(sample, (o) => setDone((d) => [...d, o]));
    setState(complete ? 'ready' : 'stopped');
  };
  const good = done.filter((o) => o.ok).length, acted = done.filter((o) => o.acted).length;
  return (
    <div className="measure">
      <button type="button" disabled={state === 'busy'} onClick={() => void start()}>{state === 'busy' ? `${done.length} van ${TRIALS.length}` : `Meet Claude met ${TRIALS.length} zinnen`}</button>
      {state === 'idle' && <p>Dit telt mee voor je eigen gebruik van Claude.</p>}
      {state === 'stopped' && <p role="status">Gestopt na {done.length} zinnen, want Claude gaf geen antwoord meer.</p>}
      {done.length > 0 && state !== 'busy' && <><p role="status">{good} van {done.length} goed. {acted} keer zou er ten onrechte iets gebeuren na jouw ja.</p>
        <ul>{done.filter((o) => !o.ok).map((o) => <li key={o.sentence}><strong>{o.sentence}</strong><span className="what">{o.got}</span></li>)}</ul></>}
    </div>
  );
}

export function Talk() {
  const [state, setState] = useState<State | null>(null), [day, setDay] = useState('mist'), [hour, setHour] = useState(17.5);
  const [text, setText] = useState(''), [turn, setTurn] = useState<Turn | null>(null), [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false), [hint, setHint] = useState(''), [aloud, setAloud] = useState(true);
  const [tools, setTools] = useState<{ dictation: Dictation | null; speech: Speech | null; sample: Sample | null }>({ dictation: null, speech: null, sample: null });
  const [favourites, setFavourites] = useState<Favourites>({});
  const spoken = useRef(''), number = useRef(0);

  useEffect(() => { void request('/api/demo', { day, hour }).then(setState); }, [day, hour]);

  const say = (reply: Reply, speech = tools.speech) => { if (speech && aloud) speech.speak(reply.say, { language: 'nl' }).catch(() => { /* the text stays on screen */ }); };

  async function send(sentence: string) {
    const heard = sentence.trim(), mine = ++number.current;
    if (!heard) return;
    setText(''); setHint('');
    const context = { previous: turn?.reply ?? null, favourites };
    let reply = ask(heard, context), guessed = false;
    if (reply.intent === 'unsure' && !reply.why && tools.sample) {
      setBusy(true);
      try {
        const rooms = state?.devices.flatMap((d) => d.report.rooms ?? []).map((r) => r.name) ?? [];
        const guess = parseMeaning(await tools.sample.json(question(heard, rooms), { modelTier: 'default' }), rooms);
        if (guess) { const second = ask(heard, { ...context, guess }); guessed = second.intent !== 'unsure'; reply = second; }
      } catch { /* the fixed rules already have an answer */ }
      setBusy(false);
      if (mine !== number.current) return;
    }
    if (reply.remember) setFavourites({ ...favourites, ...reply.remember });
    setTurn({ heard, reply, guessed });
    say(reply);
  }

  // the latest version of `send`, for the microphone that keeps its listeners
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; });

  useEffect(() => {
    let gone = false;
    void borrow<Dictation>('dictation').then((dictation) => {
      if (gone || !dictation) return;
      dictation.onPartial((e) => setText(`${spoken.current} ${e.text}`.trim()));
      dictation.onFinal((e) => { spoken.current = `${spoken.current} ${e.text}`.trim(); setText(spoken.current); });
      dictation.onState((e) => {
        setListening(e.state === 'listening');
        if (e.state === 'idle' && spoken.current) { const all = spoken.current; spoken.current = ''; void sendRef.current(all); }
      });
      setTools((t) => ({ ...t, dictation }));
    });
    void borrow<Speech>('tts').then((speech) => { if (!gone && speech) setTools((t) => ({ ...t, speech })); });
    void borrow<Sample>('sample').then((sample) => { if (!gone && sample) setTools((t) => ({ ...t, sample })); });
    return () => { gone = true; };
  }, []);

  function listen() {
    const { dictation, speech } = tools;
    if (!dictation) return;
    if (listening) { void dictation.stop().catch(() => undefined); return; }
    speech?.stop();
    spoken.current = '';
    dictation.start().catch((e: { code?: string }) => {
      setListening(false);
      setHint(e?.code === 'not_granted' ? 'De microfoon mag niet. Typen kan wel.' : 'Luisteren lukt nu niet. Typen kan wel.');
    });
  }

  const submit = (e: FormEvent) => { e.preventDefault(); void send(text); };
  const pick = (d: string) => { setDay(d); setHour({ gewoon: 8.5, mist: 17.5, zon: 13 }[d] ?? 12); setTurn(null); };
  const time = state ? clock(startOfDay(state.now) + hour * HOUR) : '';

  return (
    <main>
      <section className="answer" aria-live="polite">
        {turn ? <>
          <p className="heard">{turn.heard}</p>
          <h1 className={turn.reply.say.length > 110 ? 'long' : ''}>{turn.reply.say}</h1>
          {turn.reply.asks && <div className="row"><button type="button" className="strong" onClick={() => void send('Ja, doe maar')}>Ja, doe maar</button><button type="button" onClick={() => void send('Nee, laat maar')}>Nee, laat maar</button></div>}
          {turn.reply.steps.length > 0 && <ul>{turn.reply.steps.map((s) => (
            <li key={s.device + s.name}><strong>{s.name}</strong><span className="what">{s.what}</span><span className="who">{s.by === 'person' ? 'doe je zelf' : 'doet WattF'}</span><span className="gain">{s.gain == null ? 'onbekend' : s.gain < 0.01 ? 'niets' : euro(s.gain)}</span></li>
          ))}</ul>}
          <p className="row small">
            {turn.reply.why && <button type="button" onClick={() => void send('Waarom?')}>Waarom?</button>}
            {turn.guessed && <span>Claude hielp deze zin te begrijpen.</span>}
          </p>
        </> : <h1>{busy ? 'Even denken' : 'Zeg of typ iets.'}</h1>}
      </section>

      <section className="talk">
        <form onSubmit={submit}>
          {tools.dictation && <button type="button" className={listening ? 'mic on' : 'mic'} aria-pressed={listening} aria-label={listening ? 'Stop met luisteren' : 'Praat'} onClick={listen}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3" /></svg></button>}
          <input id="sentence" value={text} maxLength={200} autoComplete="off" aria-label="Wat wil je zeggen?" placeholder={listening ? 'Ik luister' : 'Kan de droger zo aan?'} onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="strong" disabled={busy}>{busy ? 'Even denken' : 'Vraag'}</button>
        </form>
        {hint && <p role="status">{hint}</p>}
        <div className="sentences">{SENTENCES.map((s) => <button key={s} type="button" onClick={() => void send(s)}>{s}</button>)}</div>
        <div className="day">
          <Choice name="Voorbeelddag" options={DAYS} value={day} pick={pick} />
          <label><input id="hour" type="range" min={0} max={23.75} step={0.25} value={hour} aria-label="Tijdstip" aria-valuetext={time} onChange={(e) => { setHour(Number(e.target.value)); setTurn(null); }} /><span>{time}</span></label>
          {tools.speech && <label><input id="aloud" type="checkbox" checked={aloud} onChange={(e) => { setAloud(e.target.checked); if (!e.target.checked) tools.speech?.stop(); }} />Antwoord voorlezen</label>}
        </div>
        <p className="note">Proef met verzonnen prijzen en nagebootste apparaten. WattF praat hier alsof hij al kan bedienen. Er gaat niets echt aan of uit.</p>
        {tools.sample && <Measure sample={tools.sample} />}
      </section>
    </main>
  );
}
