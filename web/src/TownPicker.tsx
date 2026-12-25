import { useId, useRef, useState } from 'react';
import { searchTowns } from '../../shared/places.ts';

const MIDDLE = 'Midden van Nederland', MOST = 6;

/** Searches all towns of the Netherlands. The list is fetched from WattF itself, once someone starts to type. */
export function TownPicker({ value, pick }: { value: string | null; pick: (name: string | null) => Promise<void> }) {
  const [text, setText] = useState<string | null>(null), [towns, setTowns] = useState<string[] | null>(null), [failed, setFailed] = useState(false), [at, setAt] = useState(0);
  // what was just chosen, because WattF only answers once the weather of that town is in
  const [chosen, setChosen] = useState<{ name: string | null } | null>(null);
  const field = useRef<HTMLInputElement>(null), id = useId(), open = text !== null, current = chosen ? chosen.name : value;
  const found = !text?.trim() ? [null] : towns ? searchTowns(towns, text, MOST) : [];
  const start = () => {
    setText('');
    setAt(0);
    setFailed(false);
    if (!towns) import('../../shared/towns.json').then((list) => setTowns(Object.keys(list.default)), () => setFailed(true));
  };
  const choose = (name: string | null) => {
    if (name !== current) {
      const mine = { name };
      setChosen(mine);
      void pick(name).then(() => setChosen((now) => (now === mine ? null : now)));
    }
    setText(null);
    field.current?.blur();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setText(null); field.current?.blur(); }
    else if (e.key === 'Enter' && found.length) choose(found[at] ?? null);
    else if (e.key === 'ArrowDown') setAt(Math.min(at + 1, found.length - 1));
    else if (e.key === 'ArrowUp') setAt(Math.max(at - 1, 0));
    else return;
    e.preventDefault();
  };
  return (
    <div className="town">
      <input ref={field} type="text" role="combobox" aria-label="Weer van" aria-expanded={open} aria-controls={id} aria-autocomplete="list" aria-activedescendant={open && found.length ? `${id}-${at}` : undefined}
        autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Zoek je plaats" value={text ?? current ?? MIDDLE}
        onFocus={start} onBlur={() => setText(null)} onChange={(e) => { setText(e.target.value); setAt(0); }} onKeyDown={keys} />
      {open && (
        <div className="found">
          <ul id={id} role="listbox" aria-label="Gevonden plaatsen">
            {/* the field keeps the focus, otherwise the list is gone before the tap arrives */}
            {found.map((name, i) => <li key={name ?? ''} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(name)}>{name ?? MIDDLE}</li>)}
          </ul>
          {!found.length && <p role="status">{failed ? 'De lijst met plaatsen laadt niet.' : towns ? 'Geen plaats gevonden.' : 'Even laden.'}</p>}
        </div>
      )}
    </div>
  );
}
