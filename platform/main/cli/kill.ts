import { execFile, type ChildProcess } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

/** Everything that a process started, on Linux. Each of its threads may have. */
function descendants(pid: number): number[] {
  let children: number[] = [];
  try {
    children = readdirSync(`/proc/${pid}/task`).flatMap((thread) => readFileSync(`/proc/${pid}/task/${thread}/children`, 'utf8').split(' ').filter(Boolean).map(Number));
  } catch {
    // It has just ended.
  }
  return children.flatMap((child) => [child, ...descendants(child)]);
}

/**
 * Ends a process and everything it started. `kill()` reaches only the process itself, and the npm
 * version of Codex is a Node wrapper around a native executable that would be left running.
 */
export function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (process.platform !== 'win32') {
    // Found before any of them ends, because then the others change parents.
    for (const pid of [...descendants(child.pid)].reverse()) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // Already gone.
      }
    }
    child.kill('SIGKILL');
    return;
  }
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
