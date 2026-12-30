import { useEffect } from 'react';
import { clock, euro } from '../../shared/format.ts';
import type { State } from '../../shared/types.ts';
import { caption } from './Dial.tsx';
import { restingPlace } from './useRest.ts';

/** Whether something is waiting that someone has to act on. */
const waiting = ({ trips, finish, bins, tasks }: State) => trips.notices.length > 0 || !!finish || !!bins.notice || tasks.due.length > 0;

/** Black, with only what it costs now. The first touch just brings the screen back and presses nothing. */
export function Rest({ state, lost, wake }: { state: State; lost: boolean; wake: () => void }) {
  useEffect(() => {
    window.addEventListener('keydown', wake);
    return () => window.removeEventListener('keydown', wake);
  }, [wake]);
  const { x, y } = restingPlace(state.now), { perHour, exporting } = state.money;
  return (
    <button type="button" className="resting" aria-label="Zet het scherm weer aan" onClick={wake}>
      <span style={{ left: `${x * 100}%`, top: `${y * 100}%`, transform: `translate(${-x * 100}%, ${-y * 100}%)` }}>
        {lost ? 'WattF antwoordt niet' : <>
          {perHour == null ? 'Meter niet bereikbaar' : <><small>{caption(perHour, exporting)}</small><strong>{euro(Math.abs(perHour))}</strong></>}
          <small>{clock(state.now)}{waiting(state) && ', er staat een melding'}</small>
        </>}
      </span>
    </button>
  );
}
