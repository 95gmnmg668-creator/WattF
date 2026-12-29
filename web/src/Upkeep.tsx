import { useState } from 'react';
import { lasting, versionName } from '../../shared/format.ts';
import type { State } from '../../shared/types.ts';
import { Row } from './Settings.tsx';
import { admitted, approve, enterCode, type Admitted } from './source.ts';

const day = (at: number) => new Date(at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' });

/** Which version this is, and the button that installs a newer one. Stands first, because this is what someone comes for. */
export function VersionRow({ state: { demo, version }, refresh }: { state: State; refresh: () => void }) {
  const [wrong, setWrong] = useState(''), [sent, setSent] = useState(false);
  if (demo || !version?.update) return null;
  const { update, next } = version, busy = sent || update.phase === 'busy';
  const go = async (at: number) => {
    setWrong(''); setSent(true);
    setWrong(await approve(at) ?? '');
    refresh();
    setSent(false);
  };
  const what = busy ? 'Bijwerken is bezig. Dit duurt een paar minuten, WattF blijft zolang werken. Daarna is het scherm even weg.'
    : wrong || (update.phase === 'failed' ? `Bijwerken is niet gelukt. ${update.problem}` : next ? `Er is een nieuwere, van ${versionName(next)}. WattF werkt alleen bij als jij erop tikt.` : version.newest ? 'Je hebt de nieuwste.' : 'Of er een nieuwere is, kon WattF nog niet nakijken.');
  return (
    <Row name="Versie" also="bijwerken update" note={`${versionName(version.at)}. ${what}`}>
      {next ? <div className="link"><button type="button" className="main" disabled={busy} onClick={() => void go(next)}>{busy ? 'Bezig' : update.phase === 'failed' ? 'Probeer opnieuw' : 'Werk bij'}</button></div> : null}
    </Row>
  );
}

/** Keeping WattF itself in order: a copy of the readings, the logbook and other devices. */
export function UpkeepRows({ state: { now, demo, backup, logbook }, refresh, read }: { state: State; refresh: () => void; read: () => void }) {
  const [code, setCode] = useState<string | null>(null), [inside, setInside] = useState<Admitted[] | null>(null), [sure, setSure] = useState<string | null>(null), [silent, setSilent] = useState(false);
  if (demo) return null;
  const open = async (remove?: string) => {
    const list = await admitted(remove);
    setSure(null); setSilent(!list);
    if (list) setInside(list);
    // the code from before no longer works, and this may have been the device itself
    if (list && remove) { setCode(null); refresh(); }
  };
  return (
    <>
      {backup && (
        <Row name="Reservekopie" also="backup" note={`${backup.at ? `Laatste: ${now - backup.at < 60 * 60_000 ? 'net' : `${lasting(now - backup.at)} geleden`}. ` : 'Nog niet gemaakt. '}Je metingen en instellingen, zonder inloggegevens. Aan de metingen is te zien wanneer er iemand thuis is, dus deel het bestand niet.`}>
          <div className="link"><a className="as-button" href="/api/backup" download>Bewaar</a></div>
        </Row>
      )}
      {logbook && (
        <Row name="Logboek" also="fouten storing" note="Wat er misging en welke patronen opvallen. Je kunt het kopiëren om Claude te laten zoeken naar verbeteringen.">
          <div className="link"><button type="button" onClick={read}>Bekijk</button></div>
        </Row>
      )}
      <Row name="Nieuw toestel" also="iphone koppelen" note={code ? 'Vul deze code in op het andere toestel. Na een herstart is het een andere, en ook als je een toestel afmeldt.' : 'Laat een telefoon of tablet toe die op dezelfde wifi zit.'}>
        {code ? <strong className="code">{code}</strong> : <div className="link"><button type="button" onClick={() => void enterCode().then(setCode)}>Toon code</button></div>}
      </Row>
      <Row name="Toegelaten toestellen" also="iphone telefoon tablet afmelden" note={silent ? 'WattF antwoordt nu niet.' : inside?.length === 0 ? 'Er is nog geen ander toestel toegelaten.' : 'Ben je een toestel kwijt, meld het dan hier af. Wat 90 dagen niet gebruikt is, moet vanzelf opnieuw de code invullen.'}>
        <div className="link"><button type="button" aria-expanded={!!inside} onClick={() => (inside ? setInside(null) : void open())}>{inside ? 'Sluit' : 'Bekijk'}</button></div>
      </Row>
      {inside?.map((d) => (
        <Row key={d.id} shown name={d.own ? `${d.name}, dit toestel` : d.name} note={`Toegelaten op ${day(d.added)}. ${d.own ? '' : d.seen == null ? 'Sinds de laatste update niet gebruikt.' : now - d.seen < 2 * 60 * 60_000 ? 'Net nog gebruikt.' : `Laatst gebruikt: ${lasting(now - d.seen)} geleden.`}`}>
          <div className="link"><button type="button" aria-label={`Meld ${d.name} af`} onClick={() => (sure === d.id ? void open(d.id) : setSure(d.id))}>{sure === d.id ? 'Zeker weten?' : 'Meld af'}</button></div>
        </Row>
      ))}
    </>
  );
}
