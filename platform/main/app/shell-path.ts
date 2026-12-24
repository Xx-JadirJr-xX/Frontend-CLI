import { spawn } from 'node:child_process';
import { userInfo } from 'node:os';
import { isAbsolute } from 'node:path';

/** Tells the tools that the workstation already did this for them. */
const DONE = 'DEV_WORKSTATION_PATH';
const LIMIT = 4000;
const MARK = '__dev-workstation__';

/** The `PATH` of a terminal of the user. null when the shell does not say. */
export function pathOfShell(shell: string, env: NodeJS.ProcessEnv = process.env, limit = LIMIT): Promise<string | null> {
  return new Promise((resolve) => {
    // A session of its own: an interactive shell would otherwise take the terminal of whoever started this program.
    const child = spawn(shell, ['-ilc', `printf '%s' '${MARK}' "$PATH" '${MARK}'`], { env, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let output = '';
    const late = setTimeout(() => {
      // With what the files of the user started, which would hold the output open.
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        // Already gone.
      }
      child.stdout.destroy();
      resolve(null);
    }, limit);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));
    child.on('error', () => resolve(null));
    child.on('close', () => {
      clearTimeout(late);
      // What the files of the user print comes around it.
      resolve(output.split(MARK)[1] || null);
    });
  });
}

/**
 * Only whole paths. Commands run inside the projects of the user, where `.` or `node_modules/.bin`
 * would let a project put its own program in the place of `git`.
 */
const wholePaths = (path: string) => path.split(':').filter((folder) => isAbsolute(folder)).join(':') || '/usr/local/bin:/usr/bin:/bin';

/**
 * On Linux a program opened from the menu does not go through the files of the shell, where nvm and npm
 * put the folders of what they install. Without this the CLIs would only be found when it is opened by the terminal.
 */
export async function useShellPath(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  if (process.platform === 'win32') return;
  // One with TERM came from a terminal, and has it all.
  if (!env[DONE] && !env.TERM) {
    env[DONE] = '1';
    env.PATH = (await pathOfShell(env.SHELL || userInfo().shell || '/bin/bash', env)) ?? env.PATH;
  }
  if (env.PATH) env.PATH = wholePaths(env.PATH);
}
