import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { launcherOf } from '@platform/main/app/agent-launcher';

export interface Bridge {
  /** The program that runs it, and the file to run. */
  executable: string;
  script: string;
  args: string[];
}

const isOption = (arg: string) => arg.startsWith('--');

/** For `cmd`. */
function windowsText({ executable, script, args }: Bridge, env: NodeJS.ProcessEnv): string {
  // `cmd` reads the file in the code page of the system, so names with accents go by their variable.
  const known = ['LOCALAPPDATA', 'APPDATA', 'USERPROFILE'].flatMap((name) => (env[name] ? [[name, env[name]] as const] : []));
  const written = (path: string) => {
    const variable = known.find(([, folder]) => path.toLowerCase().startsWith(`${folder.toLowerCase()}\\`));
    const rest = (variable ? path.slice(variable[1].length) : path).replaceAll('%', '%%');
    return `"${variable ? `%${variable[0]}%` : ''}${rest}"`;
  };
  const line = [written(executable), written(script), '--root "%~dp0.."', ...args.map((arg) => (isOption(arg) ? arg : written(arg))), '%*'].join(' ');
  return ['@echo off', 'setlocal', ...(/[^\x20-\x7e]/.test(line) ? ['chcp 65001 >nul'] : []), 'set ELECTRON_RUN_AS_NODE=1', line, ''].join('\r\n');
}

/** For the shell of Linux. */
function shellText({ executable, script, args }: Bridge): string {
  const written = (path: string) => `'${path.replaceAll("'", "'\\''")}'`;
  const line = ['exec', written(executable), written(script), '--root "$(dirname "$0")/.."', ...args.map((arg) => (isOption(arg) ? arg : written(arg))), '"$@"'].join(' ');
  return ['#!/bin/sh', 'export ELECTRON_RUN_AS_NODE=1', line, ''].join('\n');
}

/**
 * A command that the CLIs can keep in their settings: its place never changes, while the program it
 * runs may be another after an update.
 */
export const launcherText = (bridge: Bridge, env: NodeJS.ProcessEnv = process.env, platform = process.platform): string => (platform === 'win32' ? windowsText(bridge, env) : shellText(bridge));

export async function writeLauncher(root: string, bridge: Bridge): Promise<void> {
  const file = launcherOf(root);
  const text = launcherText(bridge);
  if ((await readFile(file, 'utf8').catch(() => null)) !== text) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  // Also in one that is right, because the program may have closed before getting here.
  await chmod(file, 0o755);
}
