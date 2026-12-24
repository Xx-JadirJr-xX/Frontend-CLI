// Makes the package of a tool, the file that the workstation downloads: npm run pack -- ia-desktop
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { build, chosenApps, folderOf, manifestOf, root } from './apps.mjs';

const RUNTIME = Number(/RUNTIME = (\d+)/.exec(readFileSync(join(root, 'platform', 'shared', 'package.ts'), 'utf8'))[1]);
const electron = JSON.parse(readFileSync(join(root, 'node_modules', 'electron', 'package.json'), 'utf8')).version;
if (Number(electron.split('.')[0]) !== RUNTIME) throw new Error(`RUNTIME é ${RUNTIME}, mas o Electron é ${electron}.`);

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

for (const id of chosenApps().filter((name) => name !== 'workstation')) {
  const { productName: name, version, external = [], files = [], only = {} } = manifestOf(id);
  const own = only[process.platform] ?? {};
  const { code, output } = await build(id);
  if (code !== 0) throw new Error(output);

  const zip = new yazl.ZipFile();
  const add = (folder, prefix, keep = () => true) => {
    for (const file of filesIn(folder)) {
      const inside = relative(folder, file).replaceAll('\\', '/');
      if (keep(inside)) zip.addFile(file, `${prefix}${inside}`);
    }
  };
  zip.addBuffer(Buffer.from(JSON.stringify({ id, name, version, runtime: RUNTIME }, null, 2)), 'manifest.json');
  add(join(folderOf(id), 'out'), '');
  for (const [library, path] of librariesOf([...external, ...(own.external ?? [])], id)) add(path, `node_modules/${library}/`, isNeeded);
  // Folders the tool brings as they are, such as programs of others.
  for (const extra of [...files, ...(own.files ?? [])]) add(join(folderOf(id), extra), `${extra}/`);
  zip.end();

  const target = join(root, 'release', 'tools');
  mkdirSync(target, { recursive: true });
  // The name for Windows is the one that the published workstations know.
  const base = `${id}-${version}${isWindows ? '' : '-linux'}`;
  const file = join(target, `${base}.zip`);
  await pipeline(zip.outputStream, createWriteStream(file));
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  const { size } = statSync(file);
  writeFileSync(join(target, `${base}.json`), JSON.stringify({ id, name, version, runtime: RUNTIME, size, sha256: hash.digest('hex') }, null, 2));
  console.log(`${relative(root, file)}: ${(size / 1_000_000).toFixed(1)} MB`);
}
