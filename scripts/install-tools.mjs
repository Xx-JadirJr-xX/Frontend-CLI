// Installs what only one tool uses, for those that have libraries of their own.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chosenApps, folderOf } from './apps.mjs';

for (const name of chosenApps()) {
  const cwd = folderOf(name);
  if (existsSync(join(cwd, 'package-lock.json'))) execSync('npm ci --no-audit --no-fund', { cwd, stdio: 'inherit' });
}
