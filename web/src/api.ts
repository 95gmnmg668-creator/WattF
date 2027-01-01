import { useCallback, useEffect, useRef, useState } from 'react';
import type { AircoMode, Dishes, Fan, Settings, State } from '../../shared/types.ts';
import type { Look } from '../../shared/light.ts';
import { FarClock } from '../../shared/newyear.ts';
import { Locked } from './access.ts';
import type { PointTap } from './Points.tsx';
import { request } from './source.ts';

export type Wish = { on: boolean; mode?: AircoMode } | { target: number } | { fan: Fan } | { purify: boolean };
export type BoostTap = { at: number } | { /** Begin at once. */ now: true } | { stop: string } | { id: string; yes: boolean };
export type Learn = 'start' | 'finish' | 'stop' | 'cancel' | 'forget' | 'seen';
export type Name = { add: string } | { device: string; name: string } | { remove: string };

const EVERY = 5000;

/** Keeps the state fresh. `lost` is true when WattF itself does not answer. */
export function useWattf() {
  const [state, setState] = useState<State | null>(null);
  const [lost, setLost] = useState(false);
  const [locked, setLocked] = useState(false);
  // an answer to an older question must not overwrite a newer one
  const turn = useRef(0);
  const [clock] = useState(() => new FarClock());

  const run = useCallback(async function ask(path: string, body?: unknown): Promise<void> {
    const mine = ++turn.current, asked = Date.now();
    try {
      const next = await request(path, body);
      clock.heard(next.now, asked, Date.now());
      if (mine === turn.current) setState(next);
      setLost(false);
      setLocked(false);
      // while a device was busy someone may have looked at the state from before: without a newer look its switch would jump back
      if (body !== undefined && mine !== turn.current) await ask('/api/state');
    } catch (e) {
      const shut = e instanceof Locked;
      // what was on the screen is no longer for this device
      if (shut) setState(null);
      setLocked(shut);
      setLost(!shut);
    }
  }, [clock]);

  useEffect(() => {
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await run('/api/state');
      if (!stopped) timer = setTimeout(() => void loop(), EVERY);
    };
    void loop();
    // an app that comes back to the front shows the present at once
    const back = () => { if (document.visibilityState === 'visible') void run('/api/state'); };
    document.addEventListener('visibilitychange', back);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  }, [run]);

  /** What time it is for WattF. null as long as that is not known. */
  const time = useCallback(() => clock.at(Date.now()), [clock]);

  return {
    state, lost, locked, time,
    /** Resolves once the answer is on the screen. */
    change: (patch: Partial<Settings>) => run('/api/settings', patch),
    example: (day: string | null, hour: number | null) => void run('/api/demo', { day, hour }),
    refresh: () => void run('/api/state'),
    learn: (device: string, action: Learn) => void run('/api/learn', { device, action }),
    appliance: (what: Name) => run('/api/appliance', what),
    /** Resolves once WattF knows whether it worked. */
    lamp: (device: string, lamp: string, on: boolean) => run('/api/lamp', { device, lamp, on }),
    scene: (device: string, scene: string, moving: boolean) => run('/api/scene', { device, scene, moving }),
    look: (device: string, lamp: string, look: Look) => run('/api/lamp', { device, lamp, look }),
    /** Resolves once it is sent. Whether it worked shows in the state later. */
    climate: (device: string, wish: Wish) => run('/api/climate', { device, ...wish }),
    /** Plans heating the water once more, stops it, or answers the question about it. */
    boost: (tap: BoostTap) => run('/api/boost', tap),
    /** The same for a television. */
    tvOff: (device: string) => run('/api/tv', { device }),
    dishes: (tap: Dishes) => void run('/api/finish', tap),
    /** Someone put the bin outside for this day. */
    binsOut: (out: string) => void run('/api/bins', { out }),
    /** Someone brought the bins back in, up to and including this day. */
    binsIn: (date: string) => void run('/api/bins', { in: date }),
    /** Ticks a family task, or takes that back. */
    task: (id: number, done: boolean) => void run('/api/tasks', { id, done }),
    /** Gives someone a point for a chore, or takes one back. */
    point: (tap: PointTap) => void run('/api/points', tap),
    /** Someone is going, or stays at home today. */
    leave: (id: number) => void run('/api/trips', { leave: id }),
    answer: (id: string, yes: boolean) => void run('/api/heating', { id, yes })
  };
}
