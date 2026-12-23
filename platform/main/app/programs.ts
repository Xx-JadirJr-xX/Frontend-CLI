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

function start(args: string[]): void {
  const passed = [ROOT_SWITCH, CATALOG_SWITCH].flatMap((name) => (app.commandLine.hasSwitch(name) ? [`--${name}=${app.commandLine.getSwitchValue(name)}`] : []));
  // Independent of this one: closing the workstation leaves the tools open, and the other way around.
  spawn(process.execPath, [...program(), ...args, ...passed], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
}

/** Opens the workstation, or brings it to the front. */
export const openWorkstation = () => start([]);

/** Opens a tool in a process of its own, or brings it to the front. */
export const openTool = (id: string) => start([`--tool=${id}`]);
