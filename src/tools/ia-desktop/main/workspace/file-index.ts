import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fuzzyMatch } from '@platform/shared/fuzzy';
import { git, repositoryRoot } from './git';

/** Never worth offering, and often larger than the project itself. */
const SKIPPED = new Set(['.git', 'node_modules']);
const MAX_FILES = 100_000;
/** Typing asks again on every key; the list hardly changes in between. */
const FRESH_FOR = 5000;

async function walk(root: string): Promise<string[]> {
  const files: string[] = [];
  const pending = [''];
  while (pending.length && files.length < MAX_FILES) {
    const folder = pending.pop()!;
    const entries = await readdir(join(root, folder), { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!SKIPPED.has(entry.name)) pending.push(path);
      } else if (entry.isFile()) files.push(path);
    }
  }
  return files;
}

/** The project's files, with forward slashes, leaving out what Git ignores. */
export async function listFiles(cwd: string, committedOnly = false): Promise<string[]> {
  if (!(await repositoryRoot(cwd).catch(() => null))) return walk(cwd);
  const read = async (...args: string[]) => (await git(cwd, args)).split('\0').filter(Boolean);
  if (committedOnly) return (await read('ls-tree', '-r', '--name-only', '-z', 'HEAD')).slice(0, MAX_FILES);
  const [files, deleted] = await Promise.all([
    read('ls-files', '--cached', '--others', '--exclude-standard', '--deduplicate', '-z'),
    // Still in the index, but no longer there to be read.
    read('ls-files', '--deleted', '-z'),
  ]);
  const gone = new Set(deleted);
  return files.filter((path) => !gone.has(path)).slice(0, MAX_FILES);
}

/** Whether the letters are in the text in this order. Discards most files before the costly comparison. */
function hasLetters(query: string, text: string): boolean {
  let from = 0;
  for (const letter of query) {
    from = text.indexOf(letter, from) + 1;
    if (!from) return false;
  }
  return true;
}

export class FileIndex {
  private readonly lists = new Map<string, { at: number; files: Promise<string[]> }>();

  files(cwd: string, committedOnly = false): Promise<string[]> {
    const key = `${committedOnly}:${cwd}`;
    const known = this.lists.get(key);
    if (known && Date.now() - known.at < FRESH_FOR) return known.files;
    const files = listFiles(cwd, committedOnly);
    this.lists.set(key, { at: Date.now(), files });
    files.catch(() => this.lists.delete(key));
    return files;
  }

  /** Files whose path matches, best first. The name of the file counts more than its folders. */
  async search(cwd: string, query: string, limit: number, committedOnly = false): Promise<string[]> {
    const wanted = query.replaceAll('\\', '/').trim();
    const files = await this.files(cwd, committedOnly);
    if (!wanted) return files.slice(0, limit);
    const plain = /^[\x20-\x7e]*$/.test(wanted) ? wanted.toLowerCase().replaceAll(' ', '') : null;
    return files
      .flatMap((path) => {
        // The quick test only knows letters without accents.
        if (plain && /^[\x20-\x7e]*$/.test(path) && !hasLetters(plain, path.toLowerCase())) return [];
        const name = fuzzyMatch(wanted, path.slice(path.lastIndexOf('/') + 1));
        const whole = name ? null : fuzzyMatch(wanted, path);
        return name ? [{ path, score: name.score + 500 }] : whole ? [{ path, score: whole.score }] : [];
      })
      .sort((a, b) => b.score - a.score || a.path.length - b.path.length)
      .slice(0, limit)
      .map(({ path }) => path);
  }
}
