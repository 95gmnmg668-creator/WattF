import { useState, type FormEvent } from 'react';
import { enter } from './access.ts';

const PROBLEMS = { wrong: 'Die code klopt niet.', wait: 'Te vaak een verkeerde code. Probeer het over een minuut opnieuw.', silent: 'WattF antwoordt nu niet.' };

/** The first time on a phone or tablet. */
export function Enter({ done }: { done: () => void }) {
  const [code, setCode] = useState(''), [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null), [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const answer = await enter(code).catch(() => 'silent' as const);
    setBusy(false);
    if (answer === 'ok') return done();
    setProblem(answer);
    if (answer === 'wrong') setCode('');
  }

  return (
    <main className="tablet dark enter">
      <form onSubmit={(e) => void submit(e)}>
        <h1>Vul de code in</h1>
        <p id="where">Hij staat in Terminal, op de computer waar WattF draait. Dit hoeft één keer op dit toestel.</p>
        <input value={code} inputMode="numeric" autoComplete="off" maxLength={6} aria-label="Code" aria-describedby="where" onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setProblem(null); }} />
        <p role="alert">{problem && PROBLEMS[problem]}</p>
        <button type="submit" disabled={code.length < 6 || busy}>Open WattF</button>
      </form>
    </main>
  );
}
