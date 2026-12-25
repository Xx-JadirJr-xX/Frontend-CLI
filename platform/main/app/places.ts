import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';

/** What the program was called until version 0.1.0, when IA Desktop was all of it. */
const FORMER_NAME = 'IA Desktop';
const NAME = 'Dev Workstation';

/** Options that go on from the workstation to the tools it opens. */
export const ROOT_SWITCH = 'workstation-root';
/** Another folder with the tools, for tests. Only in development. */
export const TOOLS_SWITCH = 'tools';

export interface Places {
  /** What is common to every tool: settings and trusted folders. */
  root: string;
  /** Only of one app. Also where Chromium keeps its own things, so two apps can never share it. */
  data: string;
}

/**
 * IA Desktop goes on using the folder it already had, from when it was the whole program. It is not
 * moved: Git keeps the full path of each copy of a project, and an older version may still be in use.
 */
export function placesOf(id: string, { root, former }: { root: string; former: string | null }, exists: (path: string) => boolean = existsSync): Places {
  const own = join(root, 'data', id);
  if (id !== 'ia-desktop') return { root, data: own };
  const used = [own, root, ...(former ? [former] : [])];
  return { root, data: used.find((folder) => exists(join(folder, 'ia-desktop.db'))) ?? own };
}

/** Has to come before anything asks Electron for its folders. */
export function choosePlaces(id: string): Places {
  const given = app.commandLine.getSwitchValue(ROOT_SWITCH);
  const former = given ? null : join(app.getPath('appData'), FORMER_NAME);
  const places = placesOf(id, { root: given || join(app.getPath('appData'), NAME), former });
  mkdirSync(places.data, { recursive: true });
  app.setPath('userData', places.data);
  app.setPath('sessionData', places.data);
  // The settings of version 0.1.0, once.
  const settings = join(places.root, 'settings.json');
  if (former && !existsSync(settings) && existsSync(join(former, 'settings.json'))) copyFileSync(join(former, 'settings.json'), settings);
  return places;
}
