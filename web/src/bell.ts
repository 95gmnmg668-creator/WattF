import { useEffect, useRef } from 'react';
import { localDate } from '../../shared/time.ts';
import type { State } from '../../shared/types.ts';

const OFF = 'wattf-geluid-uit', RUNG = 'wattf-gebeld';
const storage = {
  read: (key: string) => { try { return localStorage.getItem(key); } catch { return null; } },
  write: (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* not kept */ } }
};

/** Each screen decides for itself: the tablet may make a sound while a phone stays quiet. */
export const sound = { on: () => storage.read(OFF) !== 'ja', set: (on: boolean) => storage.write(OFF, on ? 'nee' : 'ja') };

let audio: AudioContext | null = null;
/** A browser only lets a page make a sound after someone has touched it. */
const wake = () => { audio ??= new AudioContext(); if (audio.state !== 'running') void audio.resume().catch(() => {}); return audio; };

/** Three rising notes, twice. */
export function ring() {
  const a = wake(), begin = a.currentTime + 0.05;
  [0, 0.18, 0.36, 1, 1.18, 1.36].forEach((wait, i) => {
    const tone = a.createOscillator(), loud = a.createGain(), at = begin + wait;
    tone.frequency.value = [659, 784, 1047][i % 3]!;
    loud.gain.setValueAtTime(0, at);
    loud.gain.linearRampToValueAtTime(0.5, at + 0.02);
    loud.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
    tone.connect(loud).connect(a.destination);
    tone.start(at);
    tone.stop(at + 0.55);
  });
}

/** Rings once for everyone who has to leave now. `show` brings the message into view. */
export function useBell(state: State | null, show: () => void) {
  const rung = useRef<string | null>(null);
  useEffect(() => {
    const touch = () => { wake(); };
    window.addEventListener('pointerdown', touch);
    return () => window.removeEventListener('pointerdown', touch);
  }, []);
  const day = state && localDate(state.now), due = state?.trips.notices.filter((n) => n.phase !== 'before').map((n) => n.id).join() ?? '';
  useEffect(() => {
    if (!day || !due) return;
    rung.current ??= storage.read(RUNG);
    const [before, ...ids] = (rung.current ?? '').split(' '), known = before === day ? ids : [], fresh = due.split(',').filter((id) => !known.includes(id));
    if (!fresh.length) return;
    rung.current = [day, ...known, ...fresh].join(' ');
    storage.write(RUNG, rung.current);
    show();
    if (sound.on()) ring();
  }, [day, due, show]);
}
