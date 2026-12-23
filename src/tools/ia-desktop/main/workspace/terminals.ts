import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { spawn, type IPty } from 'node-pty';
import { childEnv } from '@platform/main/cli/env';

export interface TerminalEvents {
  data: (id: string, data: string) => void;
  exit: (id: string) => void;
}

/** The full path, so a program of the same name elsewhere on the PATH is never picked. */
function shellCommand(): [string, ...string[]] {
  if (process.platform !== 'win32') return [process.env.SHELL ?? '/bin/sh'];
  return [join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), '-NoLogo'];
}

/** The user's own shells. The agents never use them. */
export class Terminals {
  private readonly open = new Map<string, IPty>();

  constructor(private readonly events: TerminalEvents) {}

  start(cwd: string, cols: number, rows: number): string {
    const id = randomUUID();
    const [shell, ...args] = shellCommand();
    const terminal = spawn(shell, args, { cwd, cols, rows, env: childEnv(), name: 'xterm-256color' });
    this.open.set(id, terminal);
    terminal.onData((data) => this.events.data(id, data));
    terminal.onExit(() => {
      if (this.open.delete(id)) this.events.exit(id);
    });
    return id;
  }

  write(id: string, data: string): void {
    this.open.get(id)?.write(data);
  }

  resize(id: string, cols: number, rows: number): void {
    this.open.get(id)?.resize(cols, rows);
  }

  stop(id: string): void {
    const terminal = this.open.get(id);
    this.open.delete(id);
    terminal?.kill();
  }

  dispose(): void {
    for (const id of [...this.open.keys()]) this.stop(id);
  }
}
