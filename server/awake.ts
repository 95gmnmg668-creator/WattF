import { spawn, type ChildProcess } from 'node:child_process';

/**
 * Keeps a Mac from falling asleep while WattF runs, with the caffeinate of macOS itself. Only on mains power, so a laptop
 * never runs its battery down for this, and the screen may still go dark. Closing the lid can still put a laptop to sleep.
 */
export class KeepAwake {
  readonly possible: boolean;
  private child: ChildProcess | null = null;
  private command: string;

  constructor(possible = process.platform === 'darwin', command = 'caffeinate') {
    this.possible = possible;
    this.command = command;
  }

  get on() { return !!this.child; }

  set(wanted: boolean) {
    if (!this.possible || wanted === this.on) return;
    if (!wanted) { this.child!.kill(); this.child = null; return; }
    // -w: it ends together with WattF, also when WattF is cut off
    const child = this.child = spawn(this.command, ['-s', '-w', String(process.pid)], { stdio: 'ignore' });
    const gone = () => { if (this.child === child) this.child = null; };
    child.on('error', (e) => { console.warn(`Mac wakker houden lukt niet: ${e.message}`); gone(); });
    child.on('exit', gone);
  }
}
