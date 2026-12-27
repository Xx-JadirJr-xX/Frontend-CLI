import { lstat, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const MAX_LISTED = 200;
const MAX_TEXT = 12_000;
const MAX_FILE = 20_000_000;

/** The end of a text, which is where a log says what went wrong. */
export const tail = (text: string, most = MAX_TEXT) => (!text ? 'Vazio.' : text.length > most ? `…${text.slice(-most)}` : text);

/** The path of something inside of a folder. Refuses what leaves it, also through a link. */
export async function inside(root: string, path: string): Promise<string> {
  const full = resolve(root, path);
  const way = relative(resolve(root), full);
  if (!way || way.startsWith('..') || isAbsolute(way)) throw new Error('Este caminho fica fora da pasta de dados do cenário.');
  let at = resolve(root);
  for (const part of way.split(sep)) {
    at = join(at, part);
    const found = await lstat(at).catch(() => null);
    if (!found) break;
    if (found.isSymbolicLink()) throw new Error('Atalhos não são permitidos aqui.');
  }
  return full;
}

export async function listFiles(root: string): Promise<string> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  const files = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
  const shown = await Promise.all(files.slice(0, MAX_LISTED).map(async (path) => `${relative(root, path).replaceAll('\\', '/')} (${(await stat(path).catch(() => null))?.size ?? 0} bytes)`));
  if (files.length > MAX_LISTED) shown.push(`… e mais ${files.length - MAX_LISTED}.`);
  return shown.join('\n') || 'Pasta vazia. O app pode gravar em outro lugar.';
}

export async function readText(path: string): Promise<string> {
  const found = await stat(path).catch(() => null);
  if (!found?.isFile()) throw new Error('Este arquivo não existe.');
  if (found.size > MAX_FILE) throw new Error('Este arquivo é grande demais para ler aqui.');
  return readFile(path, 'utf8');
}

export async function writeText(root: string, path: string, content: string): Promise<void> {
  const full = await inside(root, path);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, content);
}
