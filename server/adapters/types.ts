import type { Report } from '../../shared/types.ts';

/**
 * A connection to one device. Adapters can only read: there is deliberately no write method here.
 * Controlling devices needs the safeguards described in docs/decisions/0005-control.md first.
 */
export interface Adapter {
  /** Name shown to the user. */
  via: string;
  /** Time between reads. */
  everyMs: number;
  read(): Promise<Report>;
  close?(): void;
}
