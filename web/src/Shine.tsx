import { useState } from 'react';
import { can, colorName, hexAt, pointOf, wheelOf, whiteHex, type Look } from '../../shared/light.ts';
import type { Lamp } from '../../shared/types.ts';

const average = (all: number[]) => Math.round(all.reduce((n, x) => n + x, 0) / all.length);
const whiteName = (mirek: number) => (mirek > 380 ? 'Warm wit' : mirek > 270 ? 'Zacht wit' : mirek > 200 ? 'Helder wit' : 'Koel wit');
/** Red stands a little to the left of the top, as in the Hue app. */
const TURN = 25;

/** What burns, or everything that can when nothing burns. */
const partOf = (lamps: Lamp[]) => { const near = lamps.filter((l) => l.reachable), lit = near.filter((l) => l.on); return { part: lit.length ? lit : near, on: lit.length > 0 }; };

interface Props { name: string; lamps: Lamp[]; /** Asked and not confirmed yet. */ wish: Look | null; able: boolean; set: (look: Look) => void }

/** Brightness. Follows the finger and asks only once it is let go. When everything is off, it turns on at that brightness. */
export function Dim({ name, lamps, wish, able, set }: Props) {
  const [draft, setDraft] = useState<number | null>(null), { part, on } = partOf(lamps), dims = part.filter((l) => can(l, { brightness: 1 }));
  if (!dims.length) return null;
  const now = on ? Math.max(1, average(dims.map((l) => l.brightness!))) : 0, at = draft ?? (wish && 'brightness' in wish ? wish.brightness : now);
  const done = () => { if (draft) set({ brightness: draft }); setDraft(null); };
  return (
    <input className="dim" type="range" aria-label={`Helderheid van ${name}`} min={0} max={100} value={at} data-off={!at || undefined} aria-valuetext={at ? `${at}%` : 'Uit'} disabled={!able || !!wish} style={{ '--at': `${at}%` } as React.CSSProperties}
      onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} onPointerCancel={() => setDraft(null)} />
  );
}

/** The wheel for colours, and the same circle for warm to cold white. Shows only what at least one of the lamps can do. */
export function Wheel({ name, lamps, wish, able, set }: Props) {
  const { part } = partOf(lamps), colors = part.filter((l) => l.color), whites = part.filter((l) => l.white), free = able && !wish;
  const inWhite = whites.filter((l) => l.white!.mirek != null), first = colors.find((l) => l.white?.mirek == null), [picked, pick] = useState<'color' | 'white' | null>(null), [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  if (!colors.length && !whites.length) return null;
  const mode = !whites.length ? 'color' : !colors.length ? 'white' : picked ?? (first ? 'color' : 'white');
  const cold = Math.min(...whites.map((l) => l.white!.cold)), warm = Math.max(...whites.map((l) => l.white!.warm));

  // places run from -1 to 1, with the middle of the wheel at 0
  const spot = (hue: number, full: number) => { const a = ((hue - TURN) * Math.PI) / 180; return { x: Math.sin(a) * full, y: -Math.cos(a) * full }; };
  const read = ({ x, y }: { x: number; y: number }) => ({ hue: (((Math.atan2(x, -y) * 180) / Math.PI + TURN) % 360 + 360) % 360, full: Math.min(1, Math.hypot(x, y)) });
  const mirekAt = (y: number) => Math.round(warm - ((Math.max(-1, Math.min(1, y)) + 1) / 2) * (warm - cold));
  const point = wish && 'color' in wish ? wish.color : !wish || 'brightness' in wish ? first?.color!.point : undefined, mirek = wish && 'mirek' in wish ? wish.mirek : (!wish || 'brightness' in wish) && inWhite.length ? average(inWhite.map((l) => l.white!.mirek!)) : null;
  const place = () => { if (mode === 'white') return mirek == null ? null : { x: 0, y: ((warm - mirek) / (warm - cold)) * 2 - 1 }; if (!point) return null; const { hue, full } = wheelOf(point); return spot(hue, full); };
  const at = draft ?? place(), chosen = at && (mode === 'white' ? whiteHex(mirekAt(at.y)) : hexAt(read(at).hue, read(at).full));
  const text = !at ? 'Niet ingesteld' : mode === 'white' ? whiteName(mirekAt(at.y)) : colorName(read(at).hue, read(at).full);

  const under = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * 2 - 1, y = ((e.clientY - box.top) / box.height) * 2 - 1, far = Math.max(1, Math.hypot(x, y));
    return mode === 'white' ? { x: 0, y: Math.max(-1, Math.min(1, y)) } : { x: x / far, y: y / far };
  };
  const ask = (to: { x: number; y: number }) => { setDraft(null); set(mode === 'white' ? { mirek: mirekAt(to.y) } : { color: pointOf(hexAt(read(to).hue, read(to).full)) }); };
  const key = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (!step || !free) return;
    e.preventDefault();
    const from = at ?? { x: 0, y: 0 }, { hue, full } = read(from);
    setDraft(mode === 'white' ? { x: 0, y: Math.max(-1, Math.min(1, from.y - step[1]! + step[0]! / 100)) } : spot(hue + step[0]!, Math.max(0, Math.min(1, full + step[1]!))));
  };
  return (
    <div className="wheel" role="group" aria-label={`Licht van ${name}`} aria-busy={wish != null}>
      <div className="disc" data-mode={mode} role="slider" tabIndex={0} aria-label={mode === 'white' ? 'Wit' : 'Kleur'} aria-valuemin={0} aria-valuemax={mode === 'white' ? 100 : 359} aria-valuenow={at ? Math.round(mode === 'white' ? (at.y + 1) * 50 : read(at).hue) : 0} aria-valuetext={text} aria-disabled={!free || undefined}
        onPointerDown={(e) => { if (!free) return; e.currentTarget.setPointerCapture(e.pointerId); setDraft(under(e)); }} onPointerMove={(e) => { if (draft && e.currentTarget.hasPointerCapture(e.pointerId)) setDraft(under(e)); }}
        onPointerUp={(e) => { if (draft) ask(under(e)); }} onPointerCancel={() => setDraft(null)} onKeyDown={key} onKeyUp={() => { if (draft) ask(draft); }}>
        {at && <i style={{ left: `${(at.x + 1) * 50}%`, top: `${(at.y + 1) * 50}%`, background: chosen ?? undefined }} />}
      </div>
      {colors.length > 0 && whites.length > 0 && (
        <div className="modes" role="group" aria-label="Kleur of wit">
          <button type="button" data-mode="color" aria-label="Kleur" aria-pressed={mode === 'color'} onClick={() => pick('color')} /><button type="button" data-mode="white" aria-label="Wit" aria-pressed={mode === 'white'} onClick={() => pick('white')} />
        </div>
      )}
    </div>
  );
}
