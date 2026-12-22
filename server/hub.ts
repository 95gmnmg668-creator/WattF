import type { Device, Report } from '../shared/types.ts';
import { createAdapter } from './adapters/index.ts';
import type { Adapter } from './adapters/types.ts';
import type { Config, DeviceConfig } from './config.ts';
import type { TokenStore } from './tokens.ts';

/** Typical power in watts for devices that only tell whether they are on. */
const TYPICAL: Partial<Record<Device['kind'], { on: number; standby: number }>> = {
  tv: { on: 100, standby: 0.5 }, mediaplayer: { on: 3, standby: 0.5 }, syncbox: { on: 5, standby: 1 }, console: { on: 200, standby: 1 }
};

interface Entry { config: DeviceConfig; adapter: Adapter | null; report: Report; seen: number | null; tried: number; busy: Promise<void> | null; error: string | null; lit: Map<string, number> }

/** Reads every device at its own pace and remembers the last answer. One broken device never blocks another. */
export class Hub {
  private entries: Entry[];
  private timer: NodeJS.Timeout | undefined;
  private listeners: ((device: Device) => void)[] = [];
  private simulated: boolean;

  constructor(config: Config, tokens: TokenStore, simulated: boolean) {
    this.simulated = simulated;
    this.entries = config.devices.map((d) => ({ config: d, adapter: d.link ? createAdapter(d.link, tokens) : null, report: {}, seen: null, tried: 0, busy: null, error: null, lit: new Map() }));
  }

  onRead(listener: (device: Device) => void) { this.listeners.push(listener); }

  start() {
    void this.poll();
    this.timer = setInterval(() => void this.poll(), 1000);
  }

  stop() {
    clearInterval(this.timer);
    for (const e of this.entries) e.adapter?.close?.();
  }

  /** Reads the devices whose turn it is. With `all`, waits for a fresh answer from every device. */
  async poll(all = false) {
    await Promise.all(this.entries.map(async (e) => {
      if (!e.adapter) return;
      if (all) await e.busy;
      else if (e.busy || Date.now() - e.tried < e.adapter.everyMs) return;
      e.busy = this.read(e, e.adapter).finally(() => { e.busy = null; });
      await e.busy;
    }));
  }

  private async read(e: Entry, adapter: Adapter) {
    e.tried = Date.now();
    try {
      e.report = this.complete(e, await adapter.read());
      e.seen = Date.now();
      e.error = null;
      for (const listener of this.listeners) listener(this.describe(e, e.seen));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (e.error !== message) console.warn(`${e.config.name}: ${message}`);
      e.error = message;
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
    return { id, kind, name, via: e.adapter?.via ?? '', availability, simulated: this.simulated, seen: e.seen, report: availability === 'offline' ? {} : e.report };
  }

  devices(now = Date.now()): Device[] { return this.entries.map((e) => this.describe(e, now)); }
}
