import { readFileSync, writeFileSync } from 'node:fs';
import { open, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { DirectoryEntry, FileContent } from '@tools/ia-desktop/shared/workspace';

const MAX_FILE = 1_000_000;
const HIDDEN = new Set(['.git', 'node_modules']);

/** Resolves a path inside the project, following links, and refuses anything that leads outside. */
export async function insideProject(cwd: string, path: string): Promise<string> {
  const root = await realpath(cwd);
  const target = await realpath(resolve(root, path));
  const route = relative(root, target);
  if (route === '..' || route.startsWith(`..${sep}`) || isAbsolute(route)) throw new Error('O arquivo está fora da pasta do projeto.');
  return target;
}

export async function listDirectory(cwd: string, path: string): Promise<DirectoryEntry[]> {
  const entries = await readdir(await insideProject(cwd, path), { withFileTypes: true });
  return entries
    .filter(({ name }) => !HIDDEN.has(name))
    .map((entry) => ({ name: entry.name, path: join(path, entry.name), directory: entry.isDirectory() }))
    .sort((a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name, 'pt-BR'));
}

export async function readProjectFile(cwd: string, path: string): Promise<FileContent> {
  const file = await open(await insideProject(cwd, path), 'r');
  try {
    const { size } = await file.stat();
    if (size > MAX_FILE) return { kind: 'too-large', bytes: size };
    const content = await file.readFile();
    if (content.includes(0)) return { kind: 'binary' };
    const text = content.toString('utf8');
    return { kind: 'text', text, readOnly: !Buffer.from(text).equals(content) };
  } finally {
    await file.close();
  }
}

/** Saves a file that exists. `original` is what the user started from: if the file is no longer that, nothing is written. */
export async function writeProjectFile(cwd: string, path: string, original: string, content: string): Promise<void> {
  const target = await insideProject(cwd, path);
  // Without waiting in between: nothing else in this app can run, and another program has
  // almost no time to change the file after it was compared.
  if (!readFileSync(target).equals(Buffer.from(original))) throw new Error(`"${path}" mudou no disco desde que foi aberto.`);
  writeFileSync(target, content);
}
