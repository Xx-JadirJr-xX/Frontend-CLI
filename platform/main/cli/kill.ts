import { execFile, type ChildProcess } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

/** Everything that a process started, on Linux. Each of its threads may have. */
function descendants(pid: number): number[] {
  // Any of them may end while this looks.
  const attempt = <T,>(read: () => T[]) => {
    try {
      return read();
    } catch {
      return [];
    }
  };
  const threads = attempt(() => readdirSync(`/proc/${pid}/task`));
  const children = threads.flatMap((thread) => attempt(() => readFileSync(`/proc/${pid}/task/${thread}/children`, 'utf8').split(' ').filter(Boolean).map(Number)));
  return children.flatMap((child) => [child, ...descendants(child)]);
}

/** For `spawn`: on Linux what it starts makes a group, which `killTree` ends as a whole. On Windows it would open a console. */
export const GROUP = { detached: process.platform !== 'win32' };

/**
 * Ends a process and everything it started. `kill()` reaches only the process itself, and the npm
 * version of Codex is a Node wrapper around a native executable that would be left running.
 */
export function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return;
  const isOver = child.exitCode !== null || child.signalCode !== null;
  if (process.platform !== 'win32') {
    // Found before any of them ends, because then the others change parents. The last is the group, which
    // has what was left by one that ended first.
    for (const pid of [...(isOver ? [] : [...descendants(child.pid).reverse(), child.pid]), -child.pid]) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // Already gone.
      }
    }
    return;
  }
  if (isOver) return;
  execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, (error) => {
    if (error) child.kill();
  });
}

const kept = new Set<ChildProcess>();
let watching = false;
/**
 * Never leaves this one behind when the app ends. On Windows Node already does it, with a job that
 * holds everything it starts.
 */
export function endWithApp(child: ChildProcess): void {
  if (process.platform === 'win32') return;
  if (!watching) process.once('exit', () => kept.forEach(killTree));
  watching = true;
  kept.add(child);
  child.once('close', () => kept.delete(child));
}
