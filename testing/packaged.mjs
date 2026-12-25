import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { launchApp, root } from './launch.mjs';

/** Set by the build machine, to test the program that users get. Without it, the built workstation opens what `npm run pack` made. */
const executablePath = process.env.WORKSTATION_EXE;
const bundled = join(root, 'release', 'bundled');
if (!executablePath && !existsSync(bundled)) throw new Error('Rode antes: npm run pack');

/** Where the files of a tool are. */
export const folderOfPackaged = (id) => join(executablePath ? join(dirname(executablePath), 'resources', 'tools') : bundled, id);

/** The workstation, or one of its tools by name, as the user has them. */
export const launchPackaged = (profile, id) => launchApp('workstation', profile, [...(executablePath ? [] : [`--tools=${bundled}`]), ...(id ? [`--tool=${id}`] : [])], { executablePath });
