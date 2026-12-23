import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';

/** What the program was called until version 0.1.0, when IA Desktop was all of it. */
const FORMER_NAME = 'IA Desktop';

/**
 * Who already has data under the former name goes on using that folder. It is not moved:
 * Git keeps the full path of each copy of a project, and an older version may still be in use.
 */
export function dataFolder(appData: string, current: string, exists: (path: string) => boolean = existsSync): string {
  const former = join(appData, FORMER_NAME);
  const used = (folder: string) => exists(join(folder, 'ia-desktop.db'));
  // Opening the old version once more must not hide what was done in this one.
  return !used(current) && used(former) ? former : current;
}

/** Has to come before anything asks for the folder. One given on the command line is respected. */
export function chooseDataFolder(): void {
  if (app.commandLine.hasSwitch('user-data-dir')) return;
  const folder = dataFolder(app.getPath('appData'), app.getPath('userData'));
  app.setPath('userData', folder);
  app.setPath('sessionData', folder);
}
