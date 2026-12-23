import { execFile, type ChildProcess } from 'node:child_process';

/**
 * Ends a process and everything it started. On Windows `kill()` reaches only the
 * process itself, and the npm version of Codex is a Node wrapper around a native
 * executable that would be left running.
 */
export function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  if (process.platform !== 'win32') {
    child.kill();
    return;
  }
  execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, (error) => {
    if (error) child.kill();
  });
}
