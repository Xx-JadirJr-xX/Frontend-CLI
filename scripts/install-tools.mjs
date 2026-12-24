// Installs what only one tool uses, for those that have libraries of their own.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chosenApps, folderOf, manifestOf } from './apps.mjs';

for (const name of chosenApps()) {
  const cwd = folderOf(name);
  // `install` says which of its versions a library should bring to this system, when it is not the usual one.
  if (existsSync(join(cwd, 'package-lock.json'))) execSync(`npm ci --no-audit --no-fund ${manifestOf(name).only?.[process.platform]?.install ?? ''}`, { cwd, stdio: 'inherit' });
}
