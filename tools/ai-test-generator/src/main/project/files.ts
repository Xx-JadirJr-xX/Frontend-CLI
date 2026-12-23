import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { open, readdir, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isSecretFile, isTestFile } from './names';

const MAX_FILE = 1_000_000;
/** Folders that are never the user's own code. */
const SKIPPED = new Set(['node_modules', 'bower_components', 'vendor', 'dist', 'out', 'build', 'target', 'bin', 'obj', 'coverage', '__pycache__', 'venv']);
const MAX_FILES = 50_000;

const isOutside = (route: string) => route === '..' || route.startsWith(`..${sep}`) || isAbsolute(route);
const OUTSIDE = 'O arquivo está fora da pasta do projeto.';
const SECRET = 'Este arquivo pode guardar chaves, e a ferramenta não o abre.';

/** Where a file of the project really is, following links. Refuses anything that leads outside. */
export async function insideProject(cwd: string, path: string): Promise<string> {
  const root = await realpath(cwd);
  const target = await realpath(resolve(root, path));
  if (isOutside(relative(root, target))) throw new Error(OUTSIDE);
  return target;
}

/** By the name that was asked for and by where it leads. A colon there would be another stream of a file. */
const mayHoldKeys = (path: string, route: string) => route.includes(':') || [path, route].some((name) => isSecretFile(name.replaceAll('\\', '/')));

/** The text of a file of the project. Fails when it is missing, too large, not text, or may keep keys. */
export async function readProjectFile(cwd: string, path: string): Promise<string> {
  const target = await insideProject(cwd, path);
  if (mayHoldKeys(path, relative(await realpath(cwd), target))) throw new Error(SECRET);
  const file = await open(target, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile()) throw new Error(`"${path}" não é um arquivo.`);
    if (stat.size > MAX_FILE) throw new Error(`"${path}" é grande demais.`);
    const content = await file.readFile();
    if (content.includes(0)) throw new Error(`"${path}" não é um arquivo de texto.`);
    return content.toString('utf8');
  } finally {
    await file.close();
  }
}

/** For a folder that Git does not know. Paths have forward slashes. */
export async function walk(cwd: string): Promise<string[]> {
  const files: string[] = [];
  const pending = [''];
  while (pending.length && files.length < MAX_FILES) {
    const folder = pending.pop()!;
    const entries = await readdir(join(cwd, folder), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!SKIPPED.has(entry.name.toLowerCase()) && !entry.name.startsWith('.')) pending.push(path);
      } else if (entry.isFile()) files.push(path);
    }
  }
  return files.sort();
}

const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;

/** The path as this tool writes it, or why an AI may not write there. Looks only at the name. */
export function checkNewPath(path: string): { path: string } | { problem: string } {
  const parts = path.trim().replaceAll('\\', '/').split('/').filter((part) => part !== '.' && part !== '');
  const clean = parts.join('/');
  if (!parts.length || parts.includes('..') || /^(?:[a-z]:|\/)/i.test(path.trim().replaceAll('\\', '/'))) return { problem: OUTSIDE };
  // Percent signs would be read as variables by the command that runs the test.
  if (parts.some((part) => /[<>:"|?*%\u0000-\u001f]/.test(part) || /[. ]$/.test(part) || RESERVED.test(part)) || clean.length > 400) return { problem: 'O nome do arquivo não é válido.' };
  if (parts.some(isForbidden)) return { problem: 'A ferramenta não grava em pastas ou arquivos ocultos, nem em node_modules.' };
  return { path: clean };
}

const isForbidden = (part: string) => part.startsWith('.') || part.toLowerCase() === 'node_modules';

/**
 * Where a file is or will be, with the links of every folder on the way followed. The folders that do
 * not exist yet are left as they were written: they will be created here, so they are no links.
 */
function destination(cwd: string, path: string): { target: string; route: string } {
  const root = realpathSync.native(cwd);
  let known = resolve(root, path);
  const missing: string[] = [];
  // `lstat` also sees a link that leads nowhere, which `exists` does not.
  while (!lstatSync(known, { throwIfNoEntry: false })) {
    missing.unshift(known.slice(dirname(known).length).replace(/^[\\/]/, ''));
    known = dirname(known);
  }
  if (!existsSync(known)) throw new Error('O caminho passa por um link que não leva a lugar nenhum.');
  const target = join(realpathSync.native(known), ...missing);
  const route = relative(root, target);
  if (!route || isOutside(route)) throw new Error(OUTSIDE);
  // A link inside the project may still lead to a hidden folder of it.
  if (route.split(sep).some(isForbidden)) throw new Error('A ferramenta não grava em pastas ou arquivos ocultos, nem em node_modules.');
  return { target, route: route.replaceAll(sep, '/') };
}

/** What is there now, or null. Fails when the tool may not write there. */
export function currentContent(cwd: string, path: string): string | null {
  const { target, route } = destination(cwd, path);
  if (isSecretFile(path) || isSecretFile(route)) throw new Error(SECRET);
  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile()) throw new Error(`"${path}" já existe e não é um arquivo.`);
  if (stat.size > MAX_FILE) throw new Error(`"${path}" é grande demais.`);
  if (!isTestFile(route)) throw new Error('Este arquivo já existe e não é um teste. A ferramenta só altera testes.');
  const content = readFileSync(target);
  const text = content.toString('utf8');
  if (!Buffer.from(text).equals(content)) throw new Error(`"${path}" não está em UTF-8.`);
  return text;
}

/**
 * `original` is what the user saw: null for a file that did not exist. When the disk no longer agrees
 * nothing is written. Without waiting in between, so nothing else in this program can run.
 */
export function writeProposed(cwd: string, path: string, original: string | null, content: string): void {
  if (currentContent(cwd, path) !== original) throw new Error(`"${path}" mudou no disco desde que foi comparado.`);
  const { target } = destination(cwd, path);
  if (original !== null) return writeFileSync(target, content);
  mkdirSync(dirname(target), { recursive: true });
  // Created only if it is still not there, even if another program was faster.
  const file = openSync(destination(cwd, path).target, 'wx');
  try {
    writeFileSync(file, content);
  } finally {
    closeSync(file);
  }
}
