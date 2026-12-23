// Opens an app and follows what changes in it: npm run dev -- ai-compare. Without a name, the workstation.
import { spawn } from 'node:child_process';
import { bin, chosenApps, folderOf } from './apps.mjs';

const [name] = process.argv.length > 2 ? chosenApps() : ['workstation'];
spawn(process.execPath, [bin('electron-vite', 'bin/electron-vite.js'), 'dev', '--watch'], { cwd: folderOf(name), stdio: 'inherit' }).on('close', (code) => (process.exitCode = code ?? 0));
