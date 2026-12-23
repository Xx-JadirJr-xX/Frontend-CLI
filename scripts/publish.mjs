// Publishes the package of a tool and adds it to the catalogue that every workstation reads.
// Runs on GitHub, started by hand: "Publicar ferramenta".
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chosenApps, manifestOf, root } from './apps.mjs';

const CATALOG = 'catalogo';
const gh = (...args) => execFileSync('gh', args, { cwd: root, encoding: 'utf8' });
const exists = (tag) => {
  try {
    gh('release', 'view', tag);
    return true;
  } catch {
    return false;
  }
};

if (process.argv.length !== 3) throw new Error('Diga o nome de uma ferramenta.');
const [id] = chosenApps();
if (id === 'workstation' || id === 'platform') throw new Error('Aqui só se publicam ferramentas.');
const { version, productName } = manifestOf(id);
const files = ['zip', 'json'].map((type) => join(root, 'release', 'tools', `${id}-${version}.${type}`));
const tag = `${id}-v${version}`;
const file = join(root, 'release', 'catalog.json');
if (exists(CATALOG)) gh('release', 'download', CATALOG, '--pattern', 'catalog.json', '--output', file, '--clobber');
const catalog = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { v: 1, packages: [] };
if (catalog.packages.some((item) => item.id === id && item.version === version)) throw new Error(`${tag} já foi publicada. Suba a versão em tools/${id}/package.json.`);

const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
if (exists(tag)) {
  // An earlier attempt stopped before the catalogue. What it published is what counts, not what was packed now.
  for (const path of files) rmSync(path, { force: true });
  gh('release', 'download', tag, '--dir', join(root, 'release', 'tools'));
  const { size, sha256 } = JSON.parse(readFileSync(files[1], 'utf8'));
  const data = readFileSync(files[0]);
  if (data.length !== size || createHash('sha256').update(data).digest('hex') !== sha256) throw new Error(`${tag} ficou incompleta. Apague essa versão no GitHub e publique de novo.`);
} else {
  gh('release', 'create', tag, ...files, '--target', commit, '--title', `${productName} ${version}`, '--notes', `Pacote da ferramenta ${productName}, para baixar pela Dev Workstation.`, '--latest=false');
}
const item = JSON.parse(readFileSync(files[1], 'utf8'));
catalog.packages.push({ ...item, url: `https://github.com/${process.env.GH_REPO}/releases/download/${tag}/${id}-${version}.zip` });
writeFileSync(file, JSON.stringify(catalog, null, 2));
if (!exists(CATALOG)) gh('release', 'create', CATALOG, '--target', commit, '--title', 'Catálogo de ferramentas', '--notes', 'A lista que a Dev Workstation consulta. Atualizada a cada ferramenta publicada.', '--prerelease', '--latest=false');
// Last, so that nothing in the catalogue is missing.
gh('release', 'upload', CATALOG, file, '--clobber');
console.log(`${tag} publicada.`);
