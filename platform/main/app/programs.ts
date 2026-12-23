import { spawn } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { app } from 'electron';
import { CATALOG_SWITCH, ROOT_SWITCH } from './places';

/** In development Electron needs to be told which program to run. A tool may have been started by itself. */
function program(): string[] {
  if (app.isPackaged) return [];
  const folder = app.getAppPath();
  return [basename(dirname(folder)) === 'tools' ? join(folder, '..', '..', 'workstation') : folder];
}

/** What is only of this process: the page being developed, and the temporary place of the portable version. */
const OWN = /^(?:ELECTRON_RENDERER_URL|PORTABLE_EXECUTABLE_\w+)$/i;

function start(args: string[], executable = process.execPath): void {
  const passed = [ROOT_SWITCH, CATALOG_SWITCH].flatMap((name) => (app.commandLine.hasSwitch(name) ? [`--${name}=${app.commandLine.getSwitchValue(name)}`] : []));
  // Independent of this one: closing the workstation leaves the tools open, and the other way around.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !OWN.test(name)));
  spawn(executable, [...program(), ...args, ...passed], { env, detached: true, stdio: 'ignore', windowsHide: false }).unref();
}

/** Opens the workstation, or brings it to the front. */
export const openWorkstation = () => start([]);

/** Opens a tool in a process of its own, or brings it to the front. `executable` is a workstation, not always this one. */
export const openTool = (id: string, executable?: string) => start([`--tool=${id}`], executable);
