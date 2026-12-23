import type { Report } from '../../shared/types.ts';

/**
 * A connection to one device. Adapters can only read: there is deliberately no write method here.
 * Operating a device happens in server/control, with the safeguards of docs/decisions/0005-control.md.
 */
export interface Adapter {
  /** Name shown to the user. */
  via: string;
  /** Time between reads. */
  everyMs: number;
  read(): Promise<Report>;
  close?(): void;
}
