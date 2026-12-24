import type { LampScene } from '../../shared/types.ts';
import { Toggle } from './Toggle.tsx';

const look = (colors: string[]) => (colors.length > 1 ? `linear-gradient(135deg, ${colors.join(', ')})` : colors[0] ?? '#d5d8df');

/** The themes that the Hue app keeps for one room or zone. A tap shows one; colours that can move get a switch for that. */
export function Themes({ name, scenes, busy, able, start, trouble }: { name: string; scenes: LampScene[]; busy: (id: string) => boolean; able: boolean; start: (id: string, moving: boolean) => void; trouble: (id: string) => React.ReactNode }) {
  if (!scenes.length) return null;
  const waiting = scenes.some((s) => busy(s.id)), now = scenes.find((s) => s.active && s.moves);
  return (
    <div className="themes" role="group" aria-label={`Thema’s van ${name}`}>
      <div>{scenes.map((s) => (
        <button key={s.id} type="button" aria-pressed={s.active} aria-busy={busy(s.id)} disabled={!able} onClick={() => { if (!waiting) start(s.id, false); }}>
          <i style={{ background: look(s.colors) }} />{s.name}{s.daily && ' (hele dag)'}
        </button>
      ))}</div>
      {now && <span className="moves">Kleuren laten bewegen<Toggle name={`${now.name} laten bewegen`} on={now.moving} wish={busy(now.id) ? !now.moving : null} able={able} tap={(on) => start(now.id, on)} /></span>}
      {scenes.map((s) => <span key={s.id}>{trouble(s.id)}</span>)}
    </div>
  );
}
