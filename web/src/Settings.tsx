import { createContext, useContext, useState } from 'react';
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
import { places } from './source.ts';
import { TripRows } from './TripRows.tsx';
import { TownPicker } from './TownPicker.tsx';
import { UpkeepRows } from './Upkeep.tsx';
import { Toggle } from './Toggle.tsx';

/** When a round button stands on the first screen. */
type When = 'never' | 'summer' | 'always';

const TIPS: Record<SkyKind, string> = { laundry: 'Was buiten', sun: 'Zon op komst', cold: 'Kou op komst', windows: 'Ramen dicht', frost: 'Vorst', leave: 'Vertrek', nice: 'Opmerkingen', jacket: 'Jas' };
const amounts = (list: number[]) => list.map((value) => ({ value, label: euro(value) }));

export function SettingsScreen({ state, change, example, refresh }: { state: State; refresh: () => void; change: (patch: Partial<Settings>) => Promise<void>; example: (day: string | null, hour: number | null) => void }) {
  const [reading, setReading] = useState(false), [group, setGroup] = useState('energie'), [seek, setSeek] = useState('');
  const { settings: s, contract, demo } = state, named = s.wearers.filter((w) => w.name), round = possible(state.devices), shown = picks(state.devices, s);
  const place = (id: string, when: When) => change({ shortcuts: [...shown.all.filter((x) => x !== id), ...(when === 'never' ? [] : [id])], summerShortcuts: [...shown.summer.filter((x) => x !== id), ...(when === 'summer' ? [id] : [])] });
  if (reading) return <Logbook close={() => setReading(false)} />;
  const tips = SKY_TIPS.length - s.tipsOff.length;
  const groups = [
    { id: 'energie', name: 'Stroom en kosten', now: contract.name, rows: <>
      <Row name="Energiecontract" note={contract.dynamic ? `Beursprijs plus ${(contract.markup * 100).toFixed(1).replace('.', ',')} cent opslag en ${(contract.tax * 100).toFixed(1).replace('.', ',')} cent belasting per kWh in ${yearOf(state.now)}.` : 'Elk uur dezelfde prijs.'}>
        <select aria-label="Energiecontract" value={s.contract} onChange={(e) => change({ contract: e.target.value })}>
          {CONTRACTS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="fixed">Vast tarief</option>
        </select>
      </Row>
      {!contract.dynamic && (
        <Row name="Vast tarief per kWh" note="Wat je betaalt, en wat je krijgt voor teruglevering.">
          <Amount label="Afname" value={s.fixedBuy} save={(fixedBuy) => change({ fixedBuy })} /><Amount label="Teruglevering" value={s.fixedSell} save={(fixedSell) => change({ fixedSell })} />
        </Row>
      )}
      <Row name="Is er iemand thuis?" note="Als je weg bent, geldt overdag de grens van de nacht.">
        <Choice name="Is er iemand thuis?" value={s.home} pick={(home) => change({ home })} options={[{ value: true, label: 'Thuis' }, { value: false, label: 'Weg' }]} />
      </Row>
      <Row name="Overdag wachten vanaf" note="Zoveel moet het minstens schelen.">
        <Choice name="Overdag wachten vanaf" value={s.worthDay} pick={(worthDay) => change({ worthDay })} options={amounts([0.1, 0.2, 0.5, 1])} />
      </Row>
      <Row name="’s Nachts wachten vanaf" note="Tussen 22:00 en 07:00.">
        <Choice name="’s Nachts wachten vanaf" value={s.worthNight} pick={(worthNight) => change({ worthNight })} options={amounts([0.1, 0.2, 0.5])} />
      </Row>
</> },
    { id: 'vaatwasser', name: 'Vaatwasser', now: s.dishwasherReady == null ? 'Klaar maakt niet uit' : `Klaar voor ${String(s.dishwasherReady).padStart(2, '0')}:00`, rows: <>
      <Row name="Vaatwasser klaar voor" note={`Later alleen als stroom tot dan minstens ${euro(EXTREME)} per kWh kost.`}>
        <Choice name="Vaatwasser klaar voor" value={s.dishwasherReady} pick={(dishwasherReady) => change({ dishwasherReady })} options={[{ value: 7, label: '07:00' }, { value: 17, label: '17:00' }, { value: null, label: 'Maakt niet uit' }]} />
      </Row>
      <Row name="Vaatwasser ’s nachts" note="Een start tussen 23:00 en 07:00 voorstellen. De startknop doet dat altijd, want die bevestig je zelf.">
        <Choice name="Vaatwasser ’s nachts" value={s.dishwasherNight} pick={(dishwasherNight) => change({ dishwasherNight })} options={[{ value: false, label: 'Niet' }, { value: true, label: 'Wel' }]} />
      </Row>
      {state.devices.some((d) => d.kind === 'dishwasher' && !d.simulated && d.availability !== 'unlinked') && (
        <Row name="Wie ruimt de vaatwasser uit?" note="Staat bij de melding op Nu, en krijgt een compliment na het uitruimen. De naam blijft op je eigen computer. Leeg laten mag.">
          <Name label="Wie ruimt de vaatwasser uit?" value={s.unloader} save={(unloader) => change({ unloader })} />
        </Row>
      )}
</> },
    ...(round.some((x) => x.kind === 'airco') || state.climate ? [{ id: 'airco', name: 'Airco en verwarming', now: s.operateDaikin ? 'Bedienen aan' : 'Bedienen uit', rows: <>
      {round.some((x) => x.kind === 'airco') && (
        <Row name="Airco aanzetten" note={s.aircoMode ? `Hij gaat altijd ${MODES[s.aircoMode].toLowerCase()}.` : `Van mei tot en met september gaat hij koelen, daarbuiten verwarmen. Nu dus ${MODES[aircoMode(s, state.now)].toLowerCase()}.`}>
          <Choice<AircoMode | null> name="Airco aanzetten" value={s.aircoMode} pick={(aircoMode) => change({ aircoMode })} options={[{ value: null, label: 'Seizoen' }, { value: 'heating', label: 'Verwarmen' }, { value: 'cooling', label: 'Koelen' }, ...(s.aircoMode === 'fanOnly' || round.some((x) => x.device.report.modes?.includes('fanOnly')) ? [{ value: 'fanOnly' as const, label: 'Ventileren' }] : [])]} />
        </Row>
      )}
      {state.climate && (
        <Row name="Daikin bedienen" note="Airco’s aan en uit, met hun stand, ventilator en luchtzuivering, en de temperatuur van airco’s, verwarming en boiler. Er verandert alleen iets als iemand tikt. De boiler kan ook later extra verwarmen, als iemand dat inplant of er ja op zegt.">
          <Choice name="Daikin bedienen" value={s.operateDaikin} pick={(operateDaikin) => change({ operateDaikin })} options={[{ value: false, label: 'Uit' }, { value: true, label: 'Aan' }]} />
        </Row>
      )}
</> }] : []),
    { id: 'weer', name: 'Weer en jas', now: `${tips} van ${SKY_TIPS.length} tips aan`, rows: <>
      {demo && !demo.day && places.names().length > 0 && (
        <Row name="Weer van" note={`Kies een stad bij jou in de buurt. Verwachting opgehaald om ${clock(places.made()!)}.`}>
          <select aria-label="Weer van" value={places.current()} onChange={(e) => { places.pick(e.target.value); example(null, null); }}>
            {places.names().map((name) => <option key={name}>{name}</option>)}
          </select>
        </Row>
      )}
      {!demo?.day && places.names().length === 0 && (
        <Row name="Weer van" note="Zoek je plaats. Alleen het midden van die plaats gaat naar de weerdienst. Meldingen over het weer zijn een verwachting, geen officiële waarschuwing.">
          <TownPicker value={s.place} pick={(place) => change({ place })} />
        </Row>
      )}
      <Row name="Weertips" note="Tik een tip uit die je niet wilt zien. De regel met het weer blijft staan.">
        <div className="choice several" role="group" aria-label="Weertips">
          {SKY_TIPS.map((id) => <button key={id} type="button" aria-pressed={!s.tipsOff.includes(id)} onClick={() => change({ tipsOff: s.tipsOff.includes(id) ? s.tipsOff.filter((x) => x !== id) : [...s.tipsOff, id] })}>{TIPS[id]}</button>)}
        </div>
      </Row>
      <Row name="Wie wil eigen jasadvies?" note="Dan kan iedereen apart zeggen dat het te koud of te warm was. De namen blijven op je eigen computer. Leeg laten mag.">
        <div className="people">
          {[...named, ...(named.length < MOST_WEARERS ? [null] : [])].map((w, i) => <Name key={`${i}${w?.name}`} label={`Naam ${i + 1} voor jasadvies`} value={w?.name ?? ''} save={(name) => change({ wearers: [...named.slice(0, i), ...(name ? [w ? { ...w, name } : { name, shift: 0, settled: 0, told: null }] : []), ...named.slice(i + 1)] })} />)}
        </div>
      </Row>
</> },
    { id: 'gezin', name: 'Gezin', now: 'Agenda, kliko, vertrek', rows: <>
      {state.calendar && <CalendarRow calendar={state.calendar} now={state.now} refresh={refresh} />}
      {!demo && <BinRow bins={state.bins} refresh={refresh} />}
      <TripRows trips={state.trips} demo={!!demo} refresh={refresh} />
</> },
    { id: 'scherm', name: 'Scherm', now: `${s.look === 'light' ? 'Licht' : 'Donker'}`, rows: <>
      <Row name="Weergave" note="Op al je schermen. Nu houdt altijd de kleuren van de lucht.">
        <Choice<'dark' | 'light'> name="Weergave" value={s.look} pick={(look) => change({ look })} options={[{ value: 'dark', label: 'Donker' }, { value: 'light', label: 'Licht' }]} />
      </Row>
      {round.length > 0 && (
        <Row name="Knoppen op Nu" note={`Zet aan wat je op het eerste scherm wilt zien, hooguit ${MOST}.${round.some((x) => x.kind === 'airco') ? ' Zomer is van mei tot en met september.' : ''}`}>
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
    { id: 'wattf', name: 'WattF zelf', now: state.version?.next ? 'Nieuwe versie' : 'Versie en toestellen', rows: <>
      {state.background && (
        <Row name="Blijven lezen" note={`Ook als er geen scherm openstaat. Alleen kijken: de meter en wat via Daikin gekoppeld is.${s.keepReading ? ` ${missed(state.background.missed)}` : ''}`}>
          <Choice name="Blijven lezen" value={s.keepReading} pick={(keepReading) => change({ keepReading })} options={[{ value: true, label: 'Aan' }, { value: false, label: 'Uit' }]} />
        </Row>
      )}
      {state.background?.mac && s.keepReading && (
        <Row name="Mac wakker houden" note={s.keepAwake && !state.background.awake ? 'Dit lukt nu niet.' : 'Alleen aan de stroom, en dat kost zelf ook wat stroom. Het beeld mag uit. Met een dichte klep kan je Mac toch slapen.'}>
          <Choice name="Mac wakker houden" value={s.keepAwake} pick={(keepAwake) => change({ keepAwake })} options={[{ value: false, label: 'Uit' }, { value: true, label: 'Aan' }]} />
        </Row>
      )}
      <UpkeepRows state={state} refresh={refresh} read={() => setReading(true)} />
      {!demo?.day && state.sources.map((x) => <Row key={x.id} name={x.name} note={x.ok ? x.detail : `Ophalen lukt niet: ${x.detail}`}><span>{x.at ? `Bijgewerkt om ${clock(x.at)}` : 'Niet beschikbaar'}</span></Row>)}
</> }
  ];
  const at = groups.find((g) => g.id === group) ?? groups[0]!;
  if (location.hash === '#zoek') return (
    <div className="settings">
      <input className="seek" type="search" placeholder="Zoek een instelling" aria-label="Zoek een instelling" value={seek} onChange={(e) => setSeek(e.target.value)} />
      <Seek value={seek.trim().toLowerCase()}>{groups.map((g) => <div key={g.id}>{g.rows}</div>)}</Seek>
    </div>
  );
  return (
    <div className="grouped">
      <div className="groups" role="group" aria-label="Groepen">
        {groups.map((g) => <button key={g.id} type="button" aria-pressed={g.id === at.id} onClick={() => setGroup(g.id)}><strong>{g.name}</strong><span>{g.now}</span></button>)}
      </div>
      <div className="settings" key={at.id}>{demo && <div className="only-small"><Row name="Voorbeelddag" note="Alleen in de voorbeeldwoning."><DemoBar state={state} example={example} /></Row></div>}{at.rows}</div>
    </div>
  );
}

/** Holes are told as they are, a sleeping computer is the usual reason. */
function missed(minutes: number): string {
  if (minutes < 2) return 'Vandaag niets gemist.';
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return `Vandaag ${[hours && `${hours} uur`, rest && `${rest} ${rest === 1 ? 'minuut' : 'minuten'}`].filter(Boolean).join(' en ')} gemist, bijvoorbeeld door slaapstand.`;
}

const Sought = createContext(''), Seek = Sought.Provider;

export function Row({ name, note, children }: { name: string; note: string; children: React.ReactNode }) {
  const sought = useContext(Sought);
  if (sought && !`${name} ${note}`.toLowerCase().includes(sought)) return null;
  return <div className="row"><div><strong>{name}</strong><p>{note}</p></div><div className="controls">{children}</div></div>;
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
