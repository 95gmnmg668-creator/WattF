import { useState } from 'react';
import { lasting, versionName } from '../../shared/format.ts';
import type { State } from '../../shared/types.ts';
import { Row } from './Settings.tsx';
import { approve, enterCode } from './source.ts';

/** Keeping WattF itself in order: a new version, a copy of the readings and another device. */
export function UpkeepRows({ state: { now, demo, version, backup, logbook }, refresh, read }: { state: State; refresh: () => void; read: () => void }) {
  const [wrong, setWrong] = useState(''), [sent, setSent] = useState(false), [code, setCode] = useState<string | null>(null);
  if (demo) return null;
  const { update, next } = version ?? {}, busy = sent || update?.phase === 'busy';
  const go = async (at: number) => {
    setWrong(''); setSent(true);
    setWrong(await approve(at) ?? '');
    refresh();
    setSent(false);
  };
  const what = !version ? '' : busy ? 'Bijwerken is bezig. Dit duurt een paar minuten, WattF blijft zolang werken. Daarna is het scherm even weg.'
    : wrong || (update?.phase === 'failed' ? `Bijwerken is niet gelukt. ${update.problem}` : next ? `Er is een nieuwere, van ${versionName(next)}. WattF werkt alleen bij als jij erop tikt.` : version.newest ? 'Je hebt de nieuwste.' : 'Of er een nieuwere is, kon WattF nog niet nakijken.');
  return (
    <>
      {version && update && (
        <Row name="Versie" note={`${versionName(version.at)}. ${what}`}>
          {next ? <div className="link"><button type="button" disabled={busy} onClick={() => void go(next)}>{busy ? 'Bezig' : update.phase === 'failed' ? 'Probeer opnieuw' : 'Werk bij'}</button></div> : null}
        </Row>
      )}
      {backup && (
        <Row name="Reservekopie" note={`${backup.at ? `Laatste: ${now - backup.at < 60 * 60_000 ? 'net' : `${lasting(now - backup.at)} geleden`}. ` : 'Nog niet gemaakt. '}Je metingen en instellingen, zonder inloggegevens. Aan de metingen is te zien wanneer er iemand thuis is, dus deel het bestand niet.`}>
          <div className="link"><a className="as-button" href="/api/backup" download>Bewaar</a></div>
        </Row>
      )}
      {logbook && (
        <Row name="Logboek" note="Wat er misging en welke patronen opvallen. Je kunt het kopiëren om Claude te laten zoeken naar verbeteringen.">
          <div className="link"><button type="button" onClick={read}>Bekijk</button></div>
        </Row>
      )}
      <Row name="Nieuw toestel" note={code ? 'Vul deze code in op het andere toestel. Na een herstart is het een andere.' : 'Laat een telefoon of tablet toe die op dezelfde wifi zit.'}>
        {code ? <strong className="code">{code}</strong> : <div className="link"><button type="button" onClick={() => void enterCode().then(setCode)}>Toon code</button></div>}
      </Row>
    </>
  );
}
