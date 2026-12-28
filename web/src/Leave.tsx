import { tripText, type TripNotice } from '../../shared/trips.ts';

/** Calm until someone has to go, then large until they tap. The colour of the car tells how busy the road is. */
export function Leave({ notice, tap }: { notice: TripNotice; tap: () => void }) {
  const { title, text } = tripText(notice), early = notice.phase === 'before';
  return (
    <div className={early ? 'leave' : 'leave big'} data-crowd={notice.crowd} role={early ? 'status' : 'alert'}>
      <i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 16v3M19 16v3M3 16h18v-4l-2-1-2-5H7l-2 5-2 1zM5 11h14" /></svg></i>
      <p>{title}<span>{text}</span></p>
      <button type="button" onClick={tap}>{early ? 'Vandaag niet' : 'Ik ga'}</button>
    </div>
  );
}
