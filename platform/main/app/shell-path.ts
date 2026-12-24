import { spawn } from 'node:child_process';
import { userInfo } from 'node:os';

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
      child.kill('SIGKILL');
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
 * On Linux a program opened from the menu does not go through the files of the shell, where nvm and npm
 * put the folders of what they install. Without this the CLIs would only be found when it is opened by the terminal.
 */
export async function useShellPath(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  // One with TERM came from a terminal, and has it all.
  if (process.platform === 'win32' || env[DONE] || env.TERM) return;
  env[DONE] = '1';
  const path = await pathOfShell(env.SHELL || userInfo().shell || '/bin/bash', env);
  if (path) env.PATH = path;
}
