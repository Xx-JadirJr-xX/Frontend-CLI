// Puts together what each tool needs to run, for the system it is made on: npm run pack. It all goes inside the
// workstation, which `electron-builder` makes next.
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { APPS, build, folderOf, manifestOf, pool, root } from './apps.mjs';

const isWindows = process.platform === 'win32';
if (!isWindows && process.platform !== 'linux') throw new Error('Os pacotes são feitos no Windows ou no Linux, cada um com o seu.');

/** What libraries carry and nobody runs. Tools only run on 64-bit processors, each package in the system it was made on. */
const OTHERS = isWindows ? 'darwin-[^/]+|linux-[^/]+|win32-arm64' : 'darwin-[^/]+|win32-[^/]+|linux-arm64';
const USELESS = new RegExp(`(?:^|/)(?:${OTHERS}|src|deps|third_party|scripts|build|typings|tests?|\\.github)/|\\.(?:pdb|map|d\\.ts|d\\.mts|d\\.cts|gyp|md)$`, 'i');
/** On Linux node-pty is compiled where it is installed, and what it needs stays there. */
const COMPILED = /^build\/Release\/[^/]+\.node$/;
const isNeeded = (file) => (!isWindows && COMPILED.test(file)) || !USELESS.test(file);

function* filesIn(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true, recursive: true })) if (entry.isFile()) yield join(entry.parentPath, entry.name);
}

/** The folder of a library: the tool's own, or the one common to all. */
const libraryOf = (name, tool) => [folderOf(tool), root].map((place) => join(place, 'node_modules', name)).find((path) => existsSync(join(path, 'package.json')));

/** A library and those it needs to run. */
function librariesOf(names, tool, found = new Map()) {
  for (const name of names) {
    if (found.has(name)) continue;
    const path = libraryOf(name, tool);
    if (!path) throw new Error(`Falta instalar ${name}.`);
    found.set(name, path);
    librariesOf(Object.keys(JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')).dependencies ?? {}), tool, found);
  }
  return found;
}

const target = join(root, 'release', 'bundled');
// Nothing of an earlier one may go along.
rmSync(target, { recursive: true, force: true });

const tools = APPS.filter((name) => name !== 'workstation');
const built = await pool(tools.map((id) => () => build(id)));
for (const [index, id] of tools.entries()) {
  if (built[index].code !== 0) throw new Error(built[index].output);
  const { external = [], files = [], only = {} } = manifestOf(id);
  const own = only[process.platform] ?? {};
  let size = 0;
  /** Where things are in the folder of the tool is also where they are in the package. */
  const add = (folder, place, keep = () => true) => {
    for (const file of filesIn(folder)) {
      const inside = relative(folder, file).replaceAll('\\', '/');
      if (!keep(inside)) continue;
      const copy = join(target, id, place, inside);
      cpSync(file, copy);
      size += statSync(copy).size;
    }
  };
  add(join(folderOf(id), 'out'), 'out', (file) => !file.endsWith('.map'));
  for (const [library, path] of librariesOf([...external, ...(own.external ?? [])], id)) add(path, join('node_modules', library), isNeeded);
  // Folders the tool brings as they are, such as programs of others.
  for (const extra of [...files, ...(own.files ?? [])]) add(join(folderOf(id), extra), extra);
  console.log(`${id}: ${(size / 1_000_000).toFixed(1)} MB`);
}
