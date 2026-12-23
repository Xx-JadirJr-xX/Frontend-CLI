import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { insideProject } from './files';
import type { ChangedFile, ChangeKind, WorkspaceChanges } from '@shared/workspace';

const MAX_DIFF = 2_000_000;

/** Repository settings that would run other programs are switched off for the app's own reads. */
const SAFE = ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', '-c', 'color.ui=false'];

export class GitError extends Error {}

export function git(cwd: string, args: string[], { allowExit = [] as number[], timeout = 30_000 } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      [...SAFE, ...args],
      { cwd, timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' } },
      (error, stdout, stderr) => {
        if (!error || (typeof error.code === 'number' && allowExit.includes(error.code))) resolve(stdout);
        else if ((error as NodeJS.ErrnoException).code === 'ENOENT') reject(new GitError('O Git não foi encontrado nesta máquina.'));
        else reject(new GitError(stderr.trim() || error.message));
      },
    );
  });
}

export async function repositoryRoot(cwd: string): Promise<string | null> {
  try {
    return (await git(cwd, ['rev-parse', '--show-toplevel'])).trim() || null;
  } catch (error) {
    if (error instanceof GitError && /not a git repository/i.test(error.message)) return null;
    throw error;
  }
}

const KINDS: Record<string, ChangeKind> = { A: 'add', D: 'delete', R: 'rename', C: 'add' };

/** Reads `git status --porcelain=v2 -z --branch`. */
export function parseStatus(output: string): { branch: string | null; files: Omit<ChangedFile, 'added' | 'removed'>[] } {
  const fields = output.split('\0');
  const files: Omit<ChangedFile, 'added' | 'removed'>[] = [];
  let branch: string | null = null;
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index]!;
    if (field.startsWith('# branch.head ')) branch = field.slice('# branch.head '.length);
    else if (field.startsWith('? ')) files.push({ path: field.slice(2), from: null, kind: 'add', untracked: true });
    else if (/^[12u] /.test(field)) {
      const type = field[0]!;
      // Fixed number of columns before the path, which may itself contain spaces.
      const columns = { '1': 8, '2': 9, u: 10 }[type as '1' | '2' | 'u'];
      const path = field.split(' ').slice(columns).join(' ');
      const [staged = '.', unstaged = '.'] = field.slice(2, 4);
      const from = type === '2' ? (fields[++index] ?? null) : null;
      const kind: ChangeKind = type === 'u' ? 'conflict' : unstaged === 'D' ? 'delete' : (KINDS[staged] ?? KINDS[unstaged] ?? 'update');
      files.push({ path, from, kind, untracked: false });
    }
  }
  return { branch: branch === '(detached)' ? null : branch, files };
}

/** Reads `git diff --numstat -z`, where a rename spreads over three fields. */
export function parseNumstat(output: string): Map<string, { added: number | null; removed: number | null }> {
  const counts = new Map<string, { added: number | null; removed: number | null }>();
  const fields = output.split('\0');
  for (let index = 0; index < fields.length; index += 1) {
    const match = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(fields[index]!);
    if (!match) continue;
    const path = match[3] || fields[(index += 2)]!;
    const count = (value: string) => (value === '-' ? null : Number(value));
    counts.set(path, { added: count(match[1]!), removed: count(match[2]!) });
  }
  return counts;
}

/** The commit to compare with. A repository without commits is compared with an empty tree. */
async function baseline(root: string): Promise<string> {
  const head = await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], { allowExit: [1] });
  return head.trim() || EMPTY_TREE;
}

/** Git knows this object in every repository, even when it was never written. */
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

export async function changes(cwd: string): Promise<WorkspaceChanges> {
  const root = await repositoryRoot(cwd);
  if (!root) return { root: null, branch: null, files: [] };
  const [status, numstat] = await Promise.all([
    git(root, ['status', '--porcelain=v2', '-z', '--branch', '--untracked-files=all']),
    baseline(root).then((base) => git(root, ['diff', '--numstat', '-z', '--no-ext-diff', '--no-textconv', '-M', base])),
  ]);
  const { branch, files } = parseStatus(status);
  const counts = parseNumstat(numstat);
  return {
    root,
    branch,
    files: await Promise.all(
      files.map(async (file) => ({ ...file, ...(file.untracked ? await countNewFile(join(root, file.path)) : (counts.get(file.path) ?? { added: 0, removed: 0 })) })),
    ),
  };
}

async function countNewFile(path: string): Promise<{ added: number | null; removed: number | null }> {
  try {
    if ((await stat(path)).size > MAX_DIFF) return { added: null, removed: null };
    const content = await readFile(path);
    if (content.includes(0)) return { added: null, removed: null };
    const text = content.toString('utf8');
    return { added: text === '' ? 0 : text.replace(/\n$/, '').split('\n').length, removed: 0 };
  } catch {
    return { added: null, removed: null };
  }
}

export async function fileDiff(cwd: string, file: Pick<ChangedFile, 'path' | 'from' | 'untracked'>): Promise<string> {
  const root = await repositoryRoot(cwd);
  if (!root) return '';
  // Tracked paths come from Git's index; a new file is read from disk, so its place is checked.
  if (file.untracked) await insideProject(root, file.path);
  const options = ['--no-ext-diff', '--no-textconv', '-M'];
  const diff = file.untracked
    ? // `--no-index` exits with 1 when the files differ, which is always the case here.
      await git(root, ['diff', '--no-index', ...options, '--', '/dev/null', file.path], { allowExit: [1] })
    : await git(root, ['diff', ...options, await baseline(root), '--', ...(file.from ? [file.from] : []), file.path]);
  return diff.length > MAX_DIFF ? `${diff.slice(0, MAX_DIFF)}\n[diff cortado: arquivo muito grande]` : diff;
}
