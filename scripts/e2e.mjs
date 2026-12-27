// Runs the app tests, which open the built apps with fake CLIs. Of everything, or only of what is named. Needs a build.
import { existsSync, readdirSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { chosenApps, folderOf, pool, root, run } from './apps.mjs';

/** Needs the package of a tool to be made first. */
const SEPARATE = new Set(['package.mjs']);
/** Uses the real mouse, so no other window may come in front. */
const ALONE = new Set(['windows-record.mjs', 'windows-steps.mjs', 'windows-driver.mjs']);
/** About the programs of Windows. */
const isPossible = (file) => process.platform === 'win32' || !/^windows/.test(file);

const files = chosenApps().flatMap((name) => {
  const folder = join(folderOf(name), 'e2e');
  return existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith('.mjs') && !SEPARATE.has(file) && isPossible(file)).map((file) => join(folder, file)) : [];
});

const start = (file) => async () => {
  const { code, output } = await run([file]);
  console.log(`--- ${relative(root, file)} (${code === 0 ? 'ok' : 'FALHA'})\n${output.trim()}`);
  if (code !== 0) process.exitCode = 1;
};
const isAlone = (file) => ALONE.has(basename(file));
// Few windows at a time: more than that and they compete for the screen.
await pool(files.filter((file) => !isAlone(file)).map(start), 3);
await pool(files.filter(isAlone).map(start), 1);
