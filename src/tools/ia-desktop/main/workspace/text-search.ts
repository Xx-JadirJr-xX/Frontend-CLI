import type { TextMatch, TextSearch, TextSearchResult } from '@tools/ia-desktop/shared/workspace';
import { GitError, gitLines, repositoryRoot } from './git';

const MAX_MATCHES = 1000;
/** A generated file must not take the place of all the others. */
const MAX_PER_FILE = 100;
const MAX_TEXT = 300;

/** Reads a line of `git grep --line-number --null`. */
export function parseMatch(record: string): TextMatch | null {
  const [path, line, ...text] = record.split('\0');
  return path && line ? { path, line: Number(line), text: text.join('\0').replace(/\r$/, '').slice(0, MAX_TEXT) } : null;
}

/** Finds text in the project's files, leaving out what Git ignores. Also works outside a repository. */
export async function searchText(cwd: string, { query, regex, matchCase }: TextSearch): Promise<TextSearchResult> {
  const inside = await repositoryRoot(cwd);
  const matches: TextMatch[] = [];
  const perFile = new Map<string, number>();
  let more = false;
  const args = [
    'grep',
    ...(inside ? ['--untracked', '--exclude-standard'] : ['--no-index']),
    // The user's own settings for `git grep` would change the output or refuse the search.
    '--no-recurse-submodules',
    '--no-column',
    '--no-color',
    '--line-number',
    '--null',
    '-I',
    // One more than is shown, to know when something was left out.
    `--max-count=${MAX_PER_FILE + 1}`,
    regex ? '--extended-regexp' : '--fixed-strings',
    ...(matchCase ? [] : ['--ignore-case']),
    '-e',
    query,
    ...(inside ? [] : [':(exclude,glob)**/node_modules/**', ':(exclude,glob)**/.git/**']),
  ];
  await gitLines(cwd, args, (record) => {
    const match = parseMatch(record);
    if (!match) return true;
    const count = (perFile.get(match.path) ?? 0) + 1;
    perFile.set(match.path, count);
    if (count > MAX_PER_FILE) more = true;
    else if (matches.length === MAX_MATCHES) more = true;
    else matches.push(match);
    return !(more && matches.length === MAX_MATCHES);
  }).catch((error: unknown) => {
    if (error instanceof GitError && /regular expression|Unmatched|Invalid|parentheses|brackets/i.test(error.message)) throw new GitError('A expressão regular não é válida.');
    throw error;
  });
  return { matches, more };
}
