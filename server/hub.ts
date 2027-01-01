import type { Device, Report } from '../shared/types.ts';
import { createAdapter } from './adapters/index.ts';
import type { Adapter } from './adapters/types.ts';
import { problemIn } from './problem.ts';
import type { Config, DeviceConfig } from './config.ts';
import type { TokenStore } from './tokens.ts';

/** Typical power in watts for devices that only tell whether they are on. */
const TYPICAL: Partial<Record<Device['kind'], { on: number; standby: number }>> = {
  tv: { on: 100, standby: 0.5 }, mediaplayer: { on: 3, standby: 0.5 }, syncbox: { on: 5, standby: 1 }, console: { on: 200, standby: 1 }
};

interface Entry { config: DeviceConfig; adapter: Adapter | null; report: Report; seen: number | null; tried: number; busy: Promise<void> | null; error: string | null; problem: string | null; fails: number; lit: Map<string, number> }

/** Asks a silent device less often, up to once a minute. */
export const pause = (every: number, fails: number) => Math.max(every, Math.min(60_000, every * 2 ** Math.min(fails, 6)));

/** A read that never ends would keep a device waiting forever. */
function within<T>(work: Promise<T>, ms = 60_000): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('geen antwoord')), ms); })]).finally(() => clearTimeout(timer));
}

const entryOf = (config: DeviceConfig, adapter: Adapter | null): Entry => ({ config, adapter, report: {}, seen: null, tried: 0, busy: null, error: null, problem: null, fails: 0, lit: new Map() });

/** Reads every device at its own pace and remembers the last answer. One broken device never blocks another. */
export class Hub {
  private entries: Entry[];
  private timer: NodeJS.Timeout | undefined;
  private listeners: ((device: Device) => void)[] = [];
  private failures: ((device: Device, error: unknown) => void)[] = [];
  private simulated: boolean;
  /** Adds what WattF itself knows to an answer, such as the floor of a room. */
  complement: (report: Report) => Report = (report) => report;

  constructor(config: Config, tokens: TokenStore, simulated: boolean) {
    this.simulated = simulated;
    this.entries = config.devices.map((d) => entryOf(d, d.link ? createAdapter(d.link, tokens) : null));
  }

  /** Changes which devices without a link there are, while WattF runs. */
  own(devices: DeviceConfig[]) { this.entries = [...this.entries.filter((e) => e.adapter || !e.config.id.startsWith('eigen-')), ...devices.map((d) => entryOf(d, null))]; }

  onRead(listener: (device: Device) => void) { this.listeners.push(listener); }

  /** Called each time a device does not answer. */
  onFail(listener: (device: Device, error: unknown) => void) { this.failures.push(listener); }

  /** Reads on and on, but a device is left alone while `awake` is false for it. */
  start(awake: (kind: Device['kind']) => boolean = () => true) {
    const turn = () => { if (this.entries.some((e) => awake(e.config.kind))) void this.poll(false, awake); };
    turn();
    this.timer = setInterval(turn, 1000);
  }

  stop() {
    clearInterval(this.timer);
    for (const e of this.entries) e.adapter?.close?.();
  }

  /** Reads the devices whose turn it is. With `all`, waits for a fresh answer from every device. */
  async poll(all = false, awake: (kind: Device['kind']) => boolean = () => true) {
    await Promise.all(this.entries.map(async (e) => {
      if (!e.adapter || !awake(e.config.kind)) return;
      if (all) await e.busy;
      else if (e.busy || Date.now() - e.tried < pause(e.adapter.everyMs, e.fails)) return;
      e.busy = this.read(e, e.adapter).finally(() => { e.busy = null; });
      await e.busy;
    }));
  }

  /** A fresh answer from one device, after someone changed it. */
  async refresh(id: string) {
    const e = this.entries.find((x) => x.config.id === id);
    if (!e?.adapter) return;
    await e.busy;
    e.busy = this.read(e, e.adapter).finally(() => { e.busy = null; });
    await e.busy;
  }

  private async read(e: Entry, adapter: Adapter) {
    e.tried = Date.now();
    try {
      e.report = this.complete(e, await within(adapter.read()));
      e.seen = Date.now();
      e.error = e.problem = null;
      e.fails = 0;
      for (const listener of this.listeners) listener(this.describe(e, e.seen));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (e.error !== message) console.warn(`${e.config.name}: ${message}`);
      e.error = message;
      e.problem = problemIn(error);
      e.fails++;
      for (const listener of this.failures) listener(this.describe(e, Date.now()), error);
    }
  }

  private complete(e: Entry, report: Report): Report {
    const typical = e.config.typical ?? TYPICAL[e.config.kind];
    if (!report.power && typical) {
      const watts = report.activity === 'on' || report.activity === 'running' ? typical.on : report.activity === 'standby' ? typical.standby : null;
      if (watts != null) report = { ...report, power: { value: watts, quality: 'estimated' } };
    }
    if (report.rooms) {
      const rooms = report.rooms.map((r) => {
        if (!r.on) e.lit.delete(r.id);
        else if (!e.lit.has(r.id)) e.lit.set(r.id, Date.now());
        return { ...r, since: e.lit.get(r.id) ?? null };
      });
      report = { ...report, rooms };
    }
    return report;
  }

  private describe(e: Entry, now: number): Device {
    const { id, kind, name } = e.config, patience = (e.adapter?.everyMs ?? 0) * 3 + 10_000;
    const age = e.seen == null ? Infinity : now - e.seen;
    const availability = !e.adapter ? 'unlinked' : age <= patience ? 'live' : age <= Math.max(10 * 60_000, patience * 2) ? 'stale' : 'offline';
    return { id, kind, name, via: e.adapter?.via ?? '', availability, simulated: this.simulated, seen: e.seen, problem: e.problem, report: availability === 'offline' ? {} : this.complement(e.report) };
  }

  devices(now = Date.now()): Device[] { return this.entries.map((e) => this.describe(e, now)); }
}
