import { extraCost, type Hour } from './store.ts';

/** One run of an appliance that has to fit somewhere between `from` and `to`. */
export interface Job {
  id: string;
  kwh: number;
  /** Whole hours. */
  hours: number;
  /** Earliest start and latest end, as index in the hours. */
  from: number;
  to: number;
  /** Starts only after this job has finished, like a dryer after the washing machine. */
  after?: string;
  /** Never runs at the same time as these jobs. */
  notWith?: string[];
  /** Hours in which it may run, for example only while someone is awake. */
  allowed?: (index: number) => boolean;
  /** A person may start it at any time. The rules only choose which moment is proposed, they never leave it out, and other jobs make room. */
  always?: boolean;
}

export interface Placed {
  id: string;
  start: number;
  cost: number;
  /** No moment met the rules. A person may still start it, WattF does not do so by itself. */
  forced?: true;
}

/**
 * Gives every job the start that costs least, while the jobs see each other: they share the same sun and the same
 * main fuse. Goes round a few times, because the best hour for one job depends on where the others ended up.
 * A job without any possible start is left out, unless it may always run: then it starts right away.
 */
export function schedule(jobs: Job[], hours: Hour[], maxPower = Infinity): Placed[] {
  const load = hours.map(() => 0), starts = new Map<string, number>(), forced = new Set<string>(), byId = new Map(jobs.map((j) => [j.id, j]));
  const order = [...jobs].sort((a, b) => Number(!!b.always) - Number(!!a.always) || Number(!!a.after) - Number(!!b.after) || b.kwh - a.kwh);
  // a run that has to start right away may end after the last known price
  const last = (job: Job, start: number) => Math.min(start + job.hours, hours.length);
  const put = (job: Job, start: number, sign: number) => { for (let i = start; i < last(job, start); i++) load[i]! += (sign * job.kwh) / job.hours; };
  const cost = (job: Job, start: number) => {
    let sum = 0;
    for (let i = start; i < last(job, start); i++) sum += extraCost({ ...hours[i]!, use: hours[i]!.use + load[i]! }, job.kwh / job.hours);
    return sum;
  };
  const overlaps = (job: Job, start: number, other: Job) => {
    const at = starts.get(other.id);
    return at != null && start < at + other.hours && at < start + job.hours;
  };
  const fits = (job: Job, start: number) => {
    for (let i = start; i < start + job.hours; i++) {
      if (job.allowed && !job.allowed(i)) return false;
      if (hours[i]!.use + load[i]! + job.kwh / job.hours > maxPower) return false;
    }
    for (const other of jobs) {
      if (other === job) continue;
      if ((job.notWith?.includes(other.id) || other.notWith?.includes(job.id)) && overlaps(job, start, other)) return false;
      const at = starts.get(other.id);
      if (at != null && job.after === other.id && start < at + other.hours) return false;
      if (at != null && other.after === job.id && at < start + job.hours) return false;
    }
    // leave room for a job that has to follow
    const follower = jobs.find((o) => o.after === job.id);
    return !follower || start + job.hours + follower.hours <= Math.min(follower.to, hours.length);
  };
  for (let round = 0; round < 3; round++) {
    let moved = false;
    for (const job of order) {
      const old = starts.get(job.id);
      if (old != null) { put(job, old, -1); starts.delete(job.id); }
      if (job.after && byId.has(job.after) && !starts.has(job.after)) continue;
      let pick: number | null = null, least = Infinity;
      for (let s = Math.max(0, job.from); s + job.hours <= Math.min(job.to, hours.length); s++) {
        if (!fits(job, s)) continue;
        const c = cost(job, s);
        if (c < least - 1e-9) { least = c; pick = s; }
      }
      forced.delete(job.id);
      if (pick == null && job.always && job.from < hours.length) { pick = Math.max(0, job.from); forced.add(job.id); }
      if (pick == null) continue;
      put(job, pick, 1); starts.set(job.id, pick);
      if (pick !== old) moved = true;
    }
    if (!moved) break;
  }
  return order.flatMap((job) => {
    const start = starts.get(job.id);
    if (start == null) return [];
    put(job, start, -1);
    const c = cost(job, start);
    put(job, start, 1);
    return [{ id: job.id, start, cost: c, ...(forced.has(job.id) && { forced: true as const }) }];
  });
}
