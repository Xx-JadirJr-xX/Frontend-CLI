import { fuzzyFilter } from '@platform/shared/fuzzy';
import type { Snippet } from '@tool/shared/ipc';
import { readProjectFile, walk } from './files';
import { isRepository, listFiles } from './git';
import { isSecretFile } from './names';

/** Typing asks again on every key; the list hardly changes in between. */
const FRESH_FOR = 5000;
const SHOWN = 50;
/** Lines shown before and after the one that matters. */
const AROUND = 6;

const lists = new Map<string, { at: number; files: Promise<string[]> }>();

/** What can be a target or an example. Files that keep keys are not. */
export function projectFiles(cwd: string): Promise<string[]> {
  const known = lists.get(cwd);
  if (known && Date.now() - known.at < FRESH_FOR) return known.files;
  // Without Git the files are still there.
  const files = isRepository(cwd)
    .catch(() => false)
    .then((yes) => (yes ? listFiles(cwd) : walk(cwd)))
    .then((all) => all.filter((path) => !isSecretFile(path)));
  lists.set(cwd, { at: Date.now(), files });
  files.catch(() => lists.delete(cwd));
  return files;
}

export async function searchFiles(cwd: string, query: string): Promise<string[]> {
  const files = await projectFiles(cwd);
  const wanted = query.replaceAll('\\', '/').trim();
  if (!wanted) return files.slice(0, SHOWN);
  return fuzzyFilter(wanted, files, (path) => path).slice(0, SHOWN).map(({ item }) => item);
}

export async function readSnippet(cwd: string, file: string, line: number | null): Promise<Snippet> {
  const lines = (await readProjectFile(cwd, file)).split(/\r?\n/);
  const first = Math.max(1, Math.min(line ?? 1, lines.length) - AROUND);
  return { first, lines: lines.slice(first - 1, first + AROUND * 2).map((text) => text.slice(0, 500)) };
}
