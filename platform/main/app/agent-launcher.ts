import { join } from 'node:path';

const isWindows = process.platform === 'win32';

/** What the CLIs run to reach the tools. `root` is the folder of the workstation. */
export const launcherOf = (root: string) => join(root, 'agent', isWindows ? 'link.cmd' : 'link');

/** How to run it. On Windows a `.cmd` cannot be run by itself. */
export const runLauncher = (launcher: string): [string, ...string[]] => (isWindows ? ['cmd', '/d', '/c', launcher] : [launcher]);
