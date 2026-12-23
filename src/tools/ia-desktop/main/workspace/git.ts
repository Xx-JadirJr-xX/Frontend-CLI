import { execFile, spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { insideProject } from './files';
import type { ChangedFile, ChangeKind, RepositorySummary, WorkspaceChanges } from '@tools/ia-desktop/shared/workspace';

const MAX_DIFF = 2_000_000;
const MAX_LINE = 10_000;

/** Repository settings that would run other programs are switched off for the app's own reads. */
const SAFE = ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', '-c', 'color.ui=false'];

export class GitError extends Error {}

/** The app never answers questions on the user's behalf, and has no terminal to show them. */
const ENVIRONMENT = {
  GIT_OPTIONAL_LOCKS: '0',
  GIT_TERMINAL_PROMPT: '0',
  // Accepts the message Git proposes instead of opening an editor.
  GIT_EDITOR: ':',
  // Some messages are recognised by their text.
  LANGUAGE: 'en',
};

interface GitOptions {
  /** Exit codes that mean something other than a failure. */
  allowExit?: number[];
  timeout?: number;
  input?: string;
}

/**
 * Paths are names, not patterns: `a[1].txt` is one file. Only for commands that are given
 * paths, because others use patterns of their own: `stash` would leave new files behind.
 */
const takesPaths = (args: string[]) => args.includes('--') || args.includes('--pathspec-from-file=-');

/**
 * Reads a command's output line by line, for when there may be more than is worth keeping.
 * Stops it as soon as `onLine` returns false. Resolves to its exit code, or null when stopped.
 */
export function gitLines(cwd: string, args: string[], onLine: (line: string) => boolean): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', [...SAFE, ...args], { cwd, windowsHide: true, env: { ...process.env, ...ENVIRONMENT }, stdio: ['ignore', 'pipe', 'pipe'] });
    let rest = '';
    let errors = '';
    let stopped = false;
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      const lines = (rest + chunk).split('\n');
      // Lines of minified code can have megabytes. Their beginning says enough.
      rest = lines.pop()!.slice(0, MAX_LINE);
      if (!stopped && !lines.every((line) => onLine(line))) {
        stopped = true;
        child.kill();
      }
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (errors = (errors + chunk).slice(-4000)));
    child.on('error', (error: NodeJS.ErrnoException) => reject(new GitError(error.code === 'ENOENT' ? 'O Git não foi encontrado nesta máquina.' : error.message)));
    child.on('close', (code) => {
      if (stopped) return resolve(null);
      if (rest) onLine(rest);
      // 1 is how a search says it found nothing.
      if (code === 0 || code === 1) resolve(code);
      else reject(new GitError(errors.trim() || `O comando "git ${args[0]}" falhou (código ${code}).`));
    });
  });
}

export function git(cwd: string, args: string[], { allowExit = [], timeout = 30_000, input }: GitOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'git',
      [...(takesPaths(args) ? ['--literal-pathspecs'] : []), ...SAFE, ...args],
      { cwd, timeout, maxBuffer: 64 * 1024 * 1024, windowsHide: true, env: { ...process.env, ...ENVIRONMENT } },
      (error, stdout, stderr) => {
        if (!error || (typeof error.code === 'number' && allowExit.includes(error.code))) resolve(stdout);
        else if ((error as NodeJS.ErrnoException).code === 'ENOENT') reject(new GitError('O Git não foi encontrado nesta máquina.'));
        else if (error.killed) reject(new GitError('O Git demorou demais e foi interrompido.'));
        // A failed merge explains itself on the standard output.
        else reject(new GitError(stderr.trim() || stdout.trim() || `O comando "git ${args[0]}" falhou sem explicar o motivo (código ${error.code}).`));
      },
    );
    // Git may leave without reading everything; its exit code tells what happened.
    child.stdin!.on('error', () => {});
    child.stdin!.end(input);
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

export const KINDS: Record<string, ChangeKind> = { A: 'add', D: 'delete', R: 'rename', C: 'add' };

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
  return head.trim() || emptyTree(root);
}

/** Git knows this object in every repository, even when it was never written. Its id depends on the hash in use. */
export const emptyTree = async (root: string) => (await git(root, ['hash-object', '-t', 'tree', '--stdin'], { input: '' })).trim();

export async function changes(cwd: string): Promise<WorkspaceChanges> {
  const root = await repositoryRoot(cwd);
  if (!root) return { root: null, branch: null, files: [] };
  const [status, numstat] = await Promise.all([
    git(root, ['status', '--porcelain=v2', '-z', '--branch', '--untracked-files=all']),
    baseline(root).then((base) => git(root, ['diff', '--numstat', '-z', '--no-ext-diff', '--no-textconv', '-M', base])),
  ]);
  const { branch, files: entries } = parseStatus(status);
  const counts = parseNumstat(numstat);
  // A file removed from the index and written again is listed twice, as deleted and as new.
  const recreated = new Set(entries.filter(({ untracked }) => untracked).map(({ path }) => path));
  const replaced = new Set(entries.filter(({ kind, path }) => kind === 'delete' && recreated.has(path)).map(({ path }) => path));
  const files = entries
    .filter(({ kind, path }) => !(kind === 'delete' && replaced.has(path)))
    .map((file) => (replaced.has(file.path) ? { ...file, kind: 'update' as const } : file));
  return {
    root,
    branch,
    files: await Promise.all(
      files.map(async (file) => ({ ...file, ...(file.untracked ? await countUntracked(root, file) : (counts.get(file.path) ?? { added: 0, removed: 0 })) })),
    ),
  };
}

type UntrackedFile = Pick<ChangedFile, 'path' | 'kind'>;

/** Compares the file on disk with the committed one, going around the index that no longer has it. */
const againstCommit = async (root: string, path: string, ...options: string[]) =>
  git(root, ['diff', '--no-ext-diff', '--no-textconv', ...options, `${await baseline(root)}:${path}`, `./${path}`]);

async function countUntracked(root: string, { path, kind }: UntrackedFile) {
  if (kind !== 'update') return countNewFile(join(root, path));
  const [added, removed] = (await againstCommit(root, path, '--numstat')).split('\t');
  return added === undefined || removed === undefined || added === '-' ? { added: null, removed: null } : { added: Number(added), removed: Number(removed) };
}

/** null outside a repository. */
export async function summary(cwd: string): Promise<RepositorySummary | null> {
  if (!(await repositoryRoot(cwd))) return null;
  const { branch, files } = parseStatus(await git(cwd, ['status', '--porcelain=v2', '-z', '--branch', '--untracked-files=all']));
  return { branch, changed: new Set(files.map(({ path }) => path)).size };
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

export async function fileDiff(cwd: string, file: Pick<ChangedFile, 'path' | 'from' | 'untracked' | 'kind'>): Promise<string> {
  const root = await repositoryRoot(cwd);
  if (!root) return '';
  // Tracked paths come from Git's index; a new file is read from disk, so its place is checked.
  if (file.untracked) await insideProject(root, file.path);
  const options = ['--no-ext-diff', '--no-textconv', '-M'];
  const compare = async () => {
    if (!file.untracked) return git(root, ['diff', ...options, await baseline(root), '--', ...(file.from ? [file.from] : []), file.path]);
    if (file.kind === 'update') return againstCommit(root, file.path);
    // `--no-index` exits with 1 when the files differ, which is always the case here.
    return git(root, ['diff', '--no-index', ...options, '--', '/dev/null', file.path], { allowExit: [1] });
  };
  const diff = await compare();
  return diff.length > MAX_DIFF ? `${diff.slice(0, MAX_DIFF)}\n[diff cortado: arquivo muito grande]` : diff;
}
