import { z } from 'zod';
import type { Activity, Report } from '../../shared/types.ts';
import type { TokenStore } from '../tokens.ts';
import { homeConnectSession, type HomeConnectOptions } from './homeconnect-session.ts';
import type { Adapter } from './types.ts';

const status = z.object({ data: z.object({ status: z.array(z.object({ key: z.string(), value: z.unknown() })) }) });
const program = z.object({ data: z.object({ key: z.string(), options: z.array(z.object({ key: z.string(), value: z.unknown() })).default([]) }) });

const ACTIVITY: Record<string, Activity> = {
  Inactive: 'off', Ready: 'on', DelayedStart: 'ready', Run: 'running', Pause: 'running', ActionRequired: 'unknown', Finished: 'finished', Error: 'unknown', Aborting: 'unknown'
};
const PROGRAMS: Record<string, string> = { Eco50: 'Eco', Auto2: 'Auto', Quick45: 'Snel 45°', Quick65: 'Snel 65°', Kurz60: 'Snel 60°', Intensiv70: 'Intensief', NightWash: 'Stil', Glas40: 'Glas', PreRinse: 'Voorspoelen', MachineCare: 'Machinereiniging' };
export const last = (key: string) => key.split('.').at(-1) ?? key;
export const programName = (key: string) => PROGRAMS[last(key)] ?? (key.includes('.Favorite') ? 'Favoriet' : last(key));

/** "BSH.Common.Status.DoorState" with value "….Open" becomes DoorState: Open. */
export const statusValues = (answer: unknown) => new Map(status.parse(answer).data.status.map((s) => [last(s.key), last(String(s.value))]));

/** Bosch dishwasher through Home Connect. This is a cloud service: Bosch supports no official local connection. */
export function homeconnect(options: HomeConnectOptions, tokens: TokenStore): Adapter {
  const { get, appliance } = homeConnectSession(options, tokens);

  return {
    // Home Connect allows 1000 requests a day. Two requests every 4 minutes stay under that.
    via: 'Home Connect', everyMs: 240_000,
    async read(): Promise<Report> {
      const path = `/${encodeURIComponent(await appliance())}`;
      const values = statusValues(await get(`${path}/status`));
      const state = values.get('OperationState'), door = values.get('DoorState');
      const report: Report = { activity: (state && ACTIVITY[state]) || 'unknown' };
      const allowed = values.get('RemoteControlStartAllowed');
      if (allowed) report.remoteStart = allowed === 'true';
      if (door) report.door = door === 'Open' ? 'open' : 'closed';
      if (state === 'Run' || state === 'DelayedStart' || state === 'Pause') {
        const { data } = program.parse(await get(`${path}/programs/active`));
        report.program = programName(data.key);
        const left = data.options.find((o) => last(o.key) === 'RemainingProgramTime')?.value;
        const start = data.options.find((o) => last(o.key) === 'StartInRelative')?.value;
        if (state === 'DelayedStart' && typeof start === 'number') report.startsAt = Date.now() + start * 1000;
        if (typeof left === 'number') report.minutesLeft = Math.round(left / 60);
        const progress = data.options.find((o) => last(o.key) === 'ProgramProgress')?.value;
        if (state !== 'DelayedStart' && typeof progress === 'number' && progress >= 0 && progress <= 100) report.partLeft = 1 - progress / 100;
      }
      return report;
    }
  };
}
