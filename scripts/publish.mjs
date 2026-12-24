// Publishes the packages of a tool, one for each system, and adds them to the catalogues that the workstations read.
// Runs on GitHub, started by hand: "Publicar ferramenta". The packages were made before, each on its system.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPS, chosenApps, manifestOf, root } from './apps.mjs';

const CATALOG = 'catalogo';
/** The end of the names of what is of each system. Windows came first, and older workstations only know its names. */
const SYSTEMS = ['', '-linux'];
const gh = (...args) => execFileSync('gh', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' });
const filesOf = (tag) => {
  try {
    return JSON.parse(gh('release', 'view', tag, '--json', 'assets')).assets.map(({ name }) => name);
  } catch (error) {
    // Anything else is a failure to ask. Taking it for an empty catalogue would erase the one that is there.
    if (String(error.stderr).trim() === 'release not found') return null;
    throw error;
  }
};
/** Everything that was ever published. */
const publishedFiles = () => gh('api', '--paginate', `repos/${process.env.GH_REPO}/releases`, '--jq', '.[].assets[].name').split('\n');

if (process.argv.length !== 3) throw new Error('Diga o nome de uma ferramenta.');
const [id] = chosenApps();
if (id === 'workstation' || id === 'platform') throw new Error('Aqui só se publicam ferramentas.');
const { version, productName } = manifestOf(id);
const tag = `${id}-v${version}`;
const folder = join(root, 'release', 'tools');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();

const known = filesOf(CATALOG);
const catalogs = SYSTEMS.map((system) => {
  const name = `catalog${system}.json`;
  const file = join(root, 'release', name);
  if (known?.includes(name)) gh('release', 'download', CATALOG, '--pattern', name, '--output', file, '--clobber');
  else {
    // Only the first tool of a system finds no catalogue. Otherwise an earlier attempt stopped between removing the old one and putting the new.
    const isPackage = new RegExp(`^(?:${APPS.join('|')})-\\d+\\.\\d+\\.\\d+${system}\\.zip$`);
    const others = publishedFiles().filter((asset) => isPackage.test(asset) && asset !== `${id}-${version}${system}.zip`);
    if (others.length) throw new Error(`Falta ${name} na release "${CATALOG}", e já há ferramentas publicadas para este sistema. Ponha o arquivo de volta antes de publicar.`);
    rmSync(file, { force: true });
  }
  const catalog = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { v: 1, packages: [] };
  const packages = ['zip', 'json'].map((type) => `${id}-${version}${system}.${type}`);
  return { file, catalog, packages, isDone: catalog.packages.some((item) => item.id === id && item.version === version) };
});
const missing = catalogs.filter(({ isDone }) => !isDone);
if (!missing.length) throw new Error(`${tag} já foi publicada. Suba a versão em tools/${id}/package.json.`);

if (!filesOf(tag)) gh('release', 'create', tag, '--target', commit, '--title', `${productName} ${version}`, '--notes', `Pacotes da ferramenta ${productName}, para baixar pela Dev Workstation.`, '--latest=false');
for (const { packages } of missing) {
  const paths = packages.map((name) => join(folder, name));
  const published = filesOf(tag);
  if (packages.every((name) => published.includes(name))) {
    // An earlier attempt stopped before the catalogue. What it published is what counts, not what was packed now.
    for (const [index, name] of packages.entries()) gh('release', 'download', tag, '--pattern', name, '--output', paths[index], '--clobber');
  } else {
    gh('release', 'upload', tag, ...paths, '--clobber');
  }
  const { size, sha256 } = JSON.parse(readFileSync(paths[1], 'utf8'));
  const data = readFileSync(paths[0]);
  if (data.length !== size || createHash('sha256').update(data).digest('hex') !== sha256) throw new Error(`${packages[0]} ficou incompleto. Apague a versão ${tag} no GitHub e publique de novo.`);
}

for (const { file, catalog, packages } of missing) {
  const item = JSON.parse(readFileSync(join(folder, packages[1]), 'utf8'));
  catalog.packages.push({ ...item, url: `https://github.com/${process.env.GH_REPO}/releases/download/${tag}/${packages[0]}` });
  writeFileSync(file, JSON.stringify(catalog, null, 2));
}
if (!known) gh('release', 'create', CATALOG, '--target', commit, '--title', 'Catálogo de ferramentas', '--notes', 'As listas que a Dev Workstation consulta, uma para cada sistema. Atualizadas a cada ferramenta publicada.', '--prerelease', '--latest=false');
// Last, so that nothing in the catalogues is missing.
gh('release', 'upload', CATALOG, ...missing.map(({ file }) => file), '--clobber');
console.log(`${tag} publicada.`);
