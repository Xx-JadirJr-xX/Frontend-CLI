import { spawn } from 'node:child_process';
import { childEnv } from './env';
import { endWithApp, GROUP, killTree } from './kill';
import type { CliLaunch } from './locate';

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs a short CLI command to completion and captures its output. */
export function runCli(launch: CliLaunch, args: string[], timeoutMs = 20_000, cwd?: string): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(launch.command, [...launch.prefixArgs, ...args], {
      env: childEnv(),
      ...(cwd && { cwd }),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      ...GROUP,
    });
    endWithApp(child);
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      killTree(child);
      reject(new Error(`O comando não respondeu em ${Math.round(timeoutMs / 1000)} s.`));
    }, timeoutMs);
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}
