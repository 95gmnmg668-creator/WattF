import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { clock, euro } from '../../shared/format.ts';
import { EXTREME } from '../../shared/plan.ts';
import { MOST_WEARERS } from '../../shared/jacket.ts';
import { SKY_TIPS, type SkyKind } from '../../shared/skytips.ts';
import { CONTRACTS, yearOf } from '../../shared/tariff.ts';
import { aircoMode, MOST, picks, possible } from '../../shared/shortcuts.ts';
import type { AircoMode, Settings, State } from '../../shared/types.ts';
import { CalendarRow } from './CalendarRow.tsx';
import { BinRow } from './BinRow.tsx';
import { Choice } from './Choice.tsx';
import { MODES } from './Climate.tsx';
import { DemoBar } from './DemoBar.tsx';
import { Logbook } from './Logbook.tsx';
import { lookForUpdate, places } from './source.ts';
import { TripRows } from './TripRows.tsx';
import { TownPicker } from './TownPicker.tsx';
import { UpkeepRows, VersionRow } from './Upkeep.tsx';
import { Toggle } from './Toggle.tsx';

/** When a round button stands on the first screen. */
type When = 'never' | 'summer' | 'always';

const TIPS: Record<SkyKind, string> = { laundry: 'Was buiten', sun: 'Zon op komst', cold: 'Kou op komst', windows: 'Ramen dicht', frost: 'Vorst', leave: 'Vertrek', jacket: 'Jas' };
const amounts = (list: number[]) => list.map((value) => ({ value, label: euro(value) }));

export function SettingsScreen({ state, change, example, refresh, guarded, guard }: { state: State; /** Whether this screen goes black by itself. */ guarded: boolean; guard: (on: boolean) => void; refresh: () => void; change: (patch: Partial<Settings>) => Promise<void>; example: (day: string | null, hour: number | null) => void }) {
  const [reading, setReading] = useState(false), [group, setGroup] = useState<string | null>(null), [seek, setSeek] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const { settings: s, contract, demo } = state, named = s.wearers.filter((w) => w.name), round = possible(state.devices), shown = picks(state.devices, s);
  const place = (id: string, when: When) => change({ shortcuts: [...shown.all.filter((x) => x !== id), ...(when === 'never' ? [] : [id])], summerShortcuts: [...shown.summer.filter((x) => x !== id), ...(when === 'summer' ? [id] : [])] });
  // the newest version should be known by the time someone looks at it, also on a tablet that was left here
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a group opens, not at every new state
  useEffect(() => { if (!demo) void lookForUpdate().then(refresh); }, [group]);
  if (reading) return <Logbook close={() => setReading(false)} />;
  const tips = SKY_TIPS.length - s.tipsOff.length;
  const groups = [
    { id: 'energie', name: 'Stroom en kosten', now: contract.name, rows: <>
      <Row name="Energiecontract" also="tarief stroomprijs leverancier" note={contract.dynamic ? `Beursprijs plus ${(contract.markup * 100).toFixed(1).replace('.', ',')} cent opslag en ${(contract.tax * 100).toFixed(1).replace('.', ',')} cent belasting per kWh in ${yearOf(state.now)}.` : 'Elk uur dezelfde prijs.'}>
        <select aria-label="Energiecontract" value={s.contract} onChange={(e) => change({ contract: e.target.value })}>
          {CONTRACTS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="fixed">Vast tarief</option>
        </select>
      </Row>
      {!contract.dynamic && (
        <Row name="Vast tarief per kWh" also="energiecontract stroomprijs leverancier" note="Wat je betaalt, en wat je krijgt voor teruglevering.">
          <Amount label="Afname" value={s.fixedBuy} save={(fixedBuy) => change({ fixedBuy })} /><Amount label="Teruglevering" value={s.fixedSell} save={(fixedSell) => change({ fixedSell })} />
        </Row>
      )}
      <Row name="Is er iemand thuis?" also="weg vakantie afwezig" note="Als je weg bent, geldt overdag de grens van de nacht.">
        <Choice name="Is er iemand thuis?" value={s.home} pick={(home) => change({ home })} options={[{ value: true, label: 'Thuis' }, { value: false, label: 'Weg' }]} />
      </Row>
      <Row name="Overdag wachten vanaf" also="besparen bedrag" note="Zoveel moet het minstens schelen.">
        <Choice name="Overdag wachten vanaf" value={s.worthDay} pick={(worthDay) => change({ worthDay })} options={amounts([0.1, 0.2, 0.5, 1])} />
      </Row>
      <Row name="’s Nachts wachten vanaf" also="besparen bedrag" note="Tussen 22:00 en 07:00.">
        <Choice name="’s Nachts wachten vanaf" value={s.worthNight} pick={(worthNight) => change({ worthNight })} options={amounts([0.1, 0.2, 0.5])} />
      </Row>
</> },
    { id: 'vaatwasser', name: 'Vaatwasser', now: s.dishwasherReady == null ? 'Geen vaste eindtijd' : `Klaar voor ${String(s.dishwasherReady).padStart(2, '0')}:00`, rows: <>
      <Row name="Vaatwasser klaar voor" note={`Later alleen als stroom tot dan minstens ${euro(EXTREME)} per kWh kost.`}>
        <Choice name="Vaatwasser klaar voor" value={s.dishwasherReady} pick={(dishwasherReady) => change({ dishwasherReady })} options={[{ value: 7, label: '07:00' }, { value: 17, label: '17:00' }, { value: null, label: 'Maakt niet uit' }]} />
      </Row>
      <Row name="Vaatwasser ’s nachts" note="Een start tussen 23:00 en 07:00 voorstellen. De startknop doet dat altijd, want die bevestig je zelf.">
        <Choice name="Vaatwasser ’s nachts" value={s.dishwasherNight} pick={(dishwasherNight) => change({ dishwasherNight })} options={[{ value: false, label: 'Niet' }, { value: true, label: 'Wel' }]} />
      </Row>
      {state.devices.some((d) => d.kind === 'dishwasher' && !d.simulated && d.availability !== 'unlinked') && (
        <Row name="Wie ruimt de vaatwasser uit?" note="Staat bij de melding op Nu. Kies uit de namen van het huishouden, bij Gezin.">
          <select aria-label="Wie ruimt de vaatwasser uit?" value={s.unloader} onChange={(e) => change({ unloader: e.target.value })}>
            <option value="">Wisselt</option>
            {[...new Set([...named.map((w) => w.name), ...(s.unloader ? [s.unloader] : [])])].map((name) => <option key={name}>{name}</option>)}
          </select>
        </Row>
      )}
</> },
    ...(round.some((x) => x.kind === 'airco') || state.climate ? [{ id: 'airco', name: 'Airco en verwarming', now: !state.climate ? 'Hoe hij aangaat' : s.operateDaikin ? 'Bedienen aan' : 'Bedienen uit', rows: <>
      {round.some((x) => x.kind === 'airco') && (
        <Row name="Airco aanzetten" note={s.aircoMode ? `Hij gaat altijd ${MODES[s.aircoMode].toLowerCase()}.` : `Van mei tot en met september gaat hij koelen, daarbuiten verwarmen. Nu dus ${MODES[aircoMode(s, state.now)].toLowerCase()}.`}>
          <Choice<AircoMode | null> name="Airco aanzetten" value={s.aircoMode} pick={(aircoMode) => change({ aircoMode })} options={[{ value: null, label: 'Seizoen' }, { value: 'heating', label: 'Verwarmen' }, { value: 'cooling', label: 'Koelen' }, ...(s.aircoMode === 'fanOnly' || round.some((x) => x.device.report.modes?.includes('fanOnly')) ? [{ value: 'fanOnly' as const, label: 'Ventileren' }] : [])]} />
        </Row>
      )}
      {state.climate && (
        <Row name="Daikin bedienen" note="Airco’s aan en uit, met hun stand, ventilator en luchtzuivering, en de temperatuur van airco’s, verwarming en boiler. Er verandert alleen iets als iemand tikt. De boiler kan ook later extra verwarmen en de verwarming een halve graad schuiven, als iemand daar ja op zegt.">
          <Choice name="Daikin bedienen" value={s.operateDaikin} pick={(operateDaikin) => change({ operateDaikin })} options={[{ value: false, label: 'Uit' }, { value: true, label: 'Aan' }]} />
        </Row>
      )}
</> }] : []),
    { id: 'weer', name: 'Weer en jas', now: `${tips} van ${SKY_TIPS.length} tips aan`, rows: <>
      {demo && !demo.day && places.names().length > 0 && (
        <Row name="Weer van" also="stad woonplaats locatie" note={`Kies een stad bij jou in de buurt. Verwachting opgehaald om ${clock(places.made()!)}.`}>
          <select aria-label="Weer van" value={places.current()} onChange={(e) => { places.pick(e.target.value); example(null, null); }}>
            {places.names().map((name) => <option key={name}>{name}</option>)}
          </select>
        </Row>
      )}
      {!demo?.day && places.names().length === 0 && (
        <Row name="Weer van" also="stad woonplaats locatie" note="Zoek je plaats. Alleen het midden van die plaats gaat naar de weerdienst. Meldingen over het weer zijn een verwachting, geen officiële waarschuwing.">
          <TownPicker value={s.place} pick={(place) => change({ place })} />
        </Row>
      )}
      <Row name="Weertips" also={`meldingen ${Object.values(TIPS).join(' ')}`} note="Tik een tip uit die je niet wilt zien. De regel met het weer blijft staan.">
        <div className="choice several" role="group" aria-label="Weertips">
          {SKY_TIPS.map((id) => <button key={id} type="button" aria-pressed={!s.tipsOff.includes(id)} onClick={() => change({ tipsOff: s.tipsOff.includes(id) ? s.tipsOff.filter((x) => x !== id) : [...s.tipsOff, id] })}>{TIPS[id]}</button>)}
        </div>
      </Row>
</> },
    { id: 'gezin', name: 'Gezin', now: 'Namen, agenda, kliko, vertrek', rows: <>
      <Row name="Namen van het huishouden" also="punten klikomaster jasadvies wie" note="Voor de punten bij klusjes, en iedereen krijgt eigen jasadvies. De namen blijven op je eigen computer.">
        <div className="people">
          {[...named, ...(named.length < MOST_WEARERS ? [null] : [])].map((w, i) => <Name key={`${i}${w?.name}`} label={`Naam ${i + 1} van het huishouden`} value={w?.name ?? ''} save={(name) => { if (!named.some((x) => x.name === name)) void change({ wearers: [...named.slice(0, i), ...(name ? [w ? { ...w, name } : { name, shift: 0, settled: 0, told: null }] : []), ...named.slice(i + 1)] }); }} />)}
        </div>
      </Row>
      {state.calendar && <CalendarRow calendar={state.calendar} now={state.now} refresh={refresh} />}
      {!demo && <BinRow bins={state.bins} refresh={refresh} />}
      <TripRows trips={state.trips} family={named.map((w) => w.name)} demo={!!demo} refresh={refresh} />
</> },
    { id: 'scherm', name: 'Scherm', now: s.look === 'light' ? 'Licht' : 'Donker', rows: <>
      {demo && <div className="only-small"><Row name="Voorbeelddag" note="Alleen in de voorbeeldwoning."><DemoBar state={state} example={example} /></Row></div>}
      <Row name="Weergave" also="licht donker thema kleur" note="Op al je schermen. Nu houdt altijd de kleuren van de lucht.">
        <Choice<'dark' | 'light'> name="Weergave" value={s.look} pick={(look) => change({ look })} options={[{ value: 'dark', label: 'Donker' }, { value: 'light', label: 'Licht' }]} />
      </Row>
      <Row name="OLED-scherm beschermen" also="inbranden inbranding schermbeveiliging zwart" note="Alleen op dit scherm. Na 5 minuten zonder aanraking wordt het zwart, met klein wat stroom nu kost. Dat verspringt elke minuut. Tik om terug te gaan. Voor een LCD-scherm is dit niet nodig.">
        <div className="link"><Toggle name="OLED-scherm beschermen" on={guarded} wish={null} tap={guard} /></div>
      </Row>
      {round.length > 0 && (
        <Row name="Knoppen op Nu" also={`startscherm ${round.map((x) => x.name).join(' ')}`} note={`Zet aan wat je op het eerste scherm wilt zien, hooguit ${MOST}.${round.some((x) => x.kind === 'airco') ? ' Zomer is van mei tot en met september.' : ''}`}>
          <div className="switches" role="group" aria-label="Knoppen op Nu">
            {round.map(({ id, kind, name }) => {
              const on = shown.all.includes(id), full = !on && shown.all.length >= MOST;
              return (
                <div key={id}><span>{name}</span>{kind === 'airco'
                  ? <Choice<When> name={name} able={!full} value={!on ? 'never' : shown.summer.includes(id) ? 'summer' : 'always'} pick={(when) => place(id, when)} options={[{ value: 'never', label: 'Uit' }, { value: 'summer', label: 'Zomer' }, { value: 'always', label: 'Altijd' }]} />
                  : <Toggle name={name} on={on} wish={null} able={!full} tap={(to) => place(id, to ? 'always' : 'never')} />}
                </div>
              );
            })}
          </div>
        </Row>
      )}
</> },
    { id: 'wattf', name: 'WattF zelf', now: state.version?.next ? 'Nieuwe versie' : 'Versie en toestellen', fresh: !!state.version?.next, rows: <>
      <VersionRow state={state} refresh={refresh} />
      {state.background && (
        <Row name="Blijven lezen" also="meten achtergrond" note={`Ook als er geen scherm openstaat. Alleen kijken: de meter en wat via Daikin gekoppeld is.${s.keepReading ? ` ${missed(state.background.missed)}` : ''}`}>
          <Choice name="Blijven lezen" value={s.keepReading} pick={(keepReading) => change({ keepReading })} options={[{ value: true, label: 'Aan' }, { value: false, label: 'Uit' }]} />
        </Row>
      )}
      {state.background?.mac && s.keepReading && (
        <Row name="Mac wakker houden" also="slaapstand blijven lezen" note={s.keepAwake && !state.background.awake ? 'Dit lukt nu niet.' : 'Alleen aan de stroom, en dat kost zelf ook wat stroom. Het beeld mag uit. Met een dichte klep kan je Mac toch slapen.'}>
          <Choice name="Mac wakker houden" value={s.keepAwake} pick={(keepAwake) => change({ keepAwake })} options={[{ value: false, label: 'Uit' }, { value: true, label: 'Aan' }]} />
        </Row>
      )}
      <UpkeepRows state={state} refresh={refresh} read={() => setReading(true)} />
      {!demo?.day && state.sources.map((x) => <Row key={x.id} name={x.name} note={x.ok ? x.detail : `Ophalen lukt niet: ${x.detail}`}><span>{x.at ? `Bijgewerkt om ${clock(x.at)}` : 'Niet beschikbaar'}</span></Row>)}
      <p className="origins">Prijzen: <Out to="https://energy-charts.info">Energy-Charts</Out>, Bundesnetzagentur | SMARD.de. Weer: <Out to="https://open-meteo.com">Open-Meteo</Out>. Beide <Out to="https://creativecommons.org/licenses/by/4.0/deed.nl">CC BY 4.0</Out>, door WattF bewerkt.</p>
</> }
  ];
  const at = groups.find((g) => g.id === group) ?? groups[0]!, sought = plain(seek ?? '');
  // an iPhone only shows its keyboard when the field gets the focus within the tap itself
  const search = () => { flushSync(() => setSeek('')); box.current!.focus(); };
  return (
    <div className="grouped" data-view={sought ? 'found' : group ? 'group' : 'groups'}>
      <div className="groups">
        <div className="seek" role="search">
          {seek == null ? <button type="button" aria-label="Zoek een instelling" onClick={search}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l5 5" /></svg></button> : (
            <>
              <input ref={box} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Zoek" aria-label="Zoek een instelling" value={seek} onChange={(e) => setSeek(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setSeek(null); }} />
              <button type="button" aria-label="Stop met zoeken" onClick={() => setSeek(null)}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
            </>
          )}
        </div>
        {groups.map((g) => <button key={g.id} type="button" className="group" aria-pressed={!sought && g.id === at.id} onClick={() => { setSeek(null); setGroup(g.id); }}><strong>{g.name}</strong><span className={g.fresh ? 'fresh' : undefined}>{g.now}</span></button>)}
      </div>
      {sought ? (
        // a new key for every search, so a row stays while someone uses it, also when its text changes
        <div className="settings hits" key={sought}>
          {groups.map((g) => <Sought key={g.id} value={{ words: sought.split(' '), group: g.name }}><section><h2>{g.name}</h2>{g.rows}</section></Sought>)}
          <p className="nothing" role="status">Geen instelling gevonden.</p>
        </div>
      ) : (
        <div className="settings" key={at.id}>
          <button type="button" className="to-groups" onClick={() => setGroup(null)}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 5-7 7 7 7" /></svg>{at.name}</button>
          {at.rows}
        </div>
      )}
    </div>
  );
}

const Out = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>;

/** Holes are told as they are, a sleeping computer is the usual reason. */
function missed(minutes: number): string {
  if (minutes < 2) return 'Vandaag niets gemist.';
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return `Vandaag ${[hours && `${hours} uur`, rest && `${rest} ${rest === 1 ? 'minuut' : 'minuten'}`].filter(Boolean).join(' en ')} gemist, bijvoorbeeld door slaapstand.`;
}

/** What someone looks for, and the group that the rows inside belong to. */
const Sought = createContext<{ words: string[]; group: string } | null>(null);
/** Without capitals, accents and punctuation, so ’s nachts is found as s nachts. */
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').replace(/ +/g, ' ').trim();

export const Check = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** `also`: other words that someone may look for. `shown`: it follows from a tap on a row that was found. */
export function Row({ name, note, also = '', shown = false, good = false, children }: { name: string; note: string; also?: string; shown?: boolean; /** Something just worked. */ good?: boolean; children: React.ReactNode }) {
  const sought = useContext(Sought);
  const [hit] = useState(() => { const text = sought && plain(`${name} ${note} ${also} ${sought.group}`); return !text || sought!.words.every((word) => text.includes(word)); });
  if (!hit && !shown) return null;
  return <div className="row"><div><strong>{name}</strong>{good ? <p className="good" role="status"><Check />{note}</p> : <p>{note}</p>}</div><div className="controls">{children}</div></div>;
}

function Name({ label, value, save }: { label: string; value: string; save: (value: string) => void }) {
  const [text, setText] = useState(value);
  return <input className="name" type="text" maxLength={14} autoComplete="off" placeholder="Naam" aria-label={label} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== value && save(text.trim())} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />;
}

function Amount({ label, value, save }: { label: string; value: number; save: (value: number) => void }) {
  const [text, setText] = useState(value.toFixed(2).replace('.', ','));
  const commit = () => {
    const n = Number(text.replace(',', '.'));
    if (text.trim() && n >= 0 && n <= 5) save(n);
    else setText(value.toFixed(2).replace('.', ','));
  };
  return <label className="field">{label}<input type="text" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></label>;
}
