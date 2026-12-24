import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { AGENT_LAUNCHER } from '@platform/shared/agent';

export const launcherOf = (root: string) => join(root, ...AGENT_LAUNCHER);

export interface Bridge {
  /** The program that runs it, and the file to run. */
  executable: string;
  script: string;
  args: string[];
}

/**
 * A command that the CLIs can keep in their settings: its place never changes, while the program it
 * runs may be another after an update.
 */
export function launcherText({ executable, script, args }: Bridge, env: NodeJS.ProcessEnv = process.env): string {
  // `cmd` reads the file in the code page of the system, so names with accents go by their variable.
  const known = ['LOCALAPPDATA', 'APPDATA', 'USERPROFILE'].flatMap((name) => (env[name] ? [[name, env[name]] as const] : []));
  const written = (path: string) => {
    const variable = known.find(([, folder]) => path.toLowerCase().startsWith(`${folder.toLowerCase()}\\`));
    const rest = (variable ? path.slice(variable[1].length) : path).replaceAll('%', '%%');
    return `"${variable ? `%${variable[0]}%` : ''}${rest}"`;
  };
  const line = [written(executable), written(script), '--root "%~dp0.."', ...args.map((arg) => (arg.startsWith('--') ? arg : written(arg))), '%*'].join(' ');
  return ['@echo off', 'setlocal', ...(/[^\x20-\x7e]/.test(line) ? ['chcp 65001 >nul'] : []), 'set ELECTRON_RUN_AS_NODE=1', line, ''].join('\r\n');
}

export async function writeLauncher(root: string, bridge: Bridge): Promise<void> {
  const file = launcherOf(root);
  const text = launcherText(bridge);
  if ((await readFile(file, 'utf8').catch(() => null)) === text) return;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
}
