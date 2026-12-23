import { randomBytes } from 'node:crypto';
import { lstat, mkdir, realpath, rm } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type { Worktree } from '@platform/shared/session';
import { git, GitError, repositoryRoot } from './git';

/** Hooks and large checkouts can take a while. */
const SLOW = { timeout: 5 * 60_000 };

export function slug(title: string): string {
  const words = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  // Short, because Windows still limits the length of a full path.
  return words.slice(0, 24).replace(/-+$/, '') || 'tarefa';
}

/** A worktree starts from a commit, so the repository needs at least one. */
export async function canIsolate(cwd: string): Promise<boolean> {
  try {
    const root = await repositoryRoot(cwd);
    return root !== null && (await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], { allowExit: [1] })).trim() !== '';
  } catch {
    return false;
  }
}

let creating: Promise<unknown> = Promise.resolve();

/**
 * Gives a conversation its own copy of the project, on its own branch. One at a time: Git
 * locks the repository while it adds a worktree and fails instead of waiting.
 */
export function createWorktree(project: string, title: string, home: string): Promise<Worktree> {
  const created = creating.then(() => addWorktree(project, title, home));
  creating = created.catch(() => {});
  return created;
}

async function addWorktree(project: string, title: string, home: string): Promise<Worktree> {
  const root = await repositoryRoot(project);
  if (!root) throw new GitError('Só é possível isolar uma conversa em um repositório Git.');
  const base = await currentBranch(root);
  const name = `${slug(title)}-${randomBytes(3).toString('hex')}`;
  const branch = `ia-desktop/${name}`;
  const path = join(home, basename(root), name);
  await mkdir(dirname(path), { recursive: true });
  await git(root, ['worktree', 'add', '-b', branch, path, 'HEAD'], SLOW);
  // The project may be a folder inside the repository.
  const inside = relative(await realpath(root), await realpath(project));
  const cwd = join(path, inside);
  if (!(await exists(cwd))) {
    // The branch was created a moment ago and has nothing of its own.
    await git(root, ['worktree', 'remove', '--force', path], SLOW);
    await git(root, ['branch', '-D', branch]);
    throw new GitError(`A pasta "${inside}" não existe no último commit, por isso a cópia ficaria sem ela. Faça o commit da pasta antes.`);
  }
  return { path, cwd, branch, base, project };
}

export const exists = (path: string) => lstat(path).then(() => true, () => false);

/** Read in full: the short form changes when a tag has the same name. */
export const currentBranch = async (cwd: string) =>
  (await git(cwd, ['symbolic-ref', '--quiet', 'HEAD'], { allowExit: [1] })).trim().replace(/^refs\/heads\//, '') || null;

export const isClean = async (cwd: string, ...options: string[]) => (await git(cwd, ['status', '--porcelain', ...options])).trim() === '';

export async function commitAll(cwd: string, message: string): Promise<void> {
  const root = await repositoryRoot(cwd);
  if (!root) throw new GitError('Esta pasta não é um repositório Git.');
  await git(root, ['add', '--all'], SLOW);
  await git(root, ['commit', '--message', message], SLOW);
}

/** What is on disk where a file has to go: something with its name, or a file where it needs a folder. */
async function obstacle(root: string, path: string): Promise<{ path: string; folder: boolean } | null> {
  const parts = path.split('/');
  for (let length = 1; length <= parts.length; length += 1) {
    const here = parts.slice(0, length).join('/');
    const found = await lstat(join(root, here)).catch(() => null);
    if (!found) return null;
    if (length === parts.length || !found.isDirectory()) return { path: here, folder: found.isDirectory() };
  }
  return null;
}

/** Windows treats names that differ only in case as the same file. */
const nameKey = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path);

/**
 * Refuses to go from one commit to another when that would replace files Git does not track.
 * Git does so without a word when they are ignored, as a local `.env` usually is, and
 * `--no-overwrite-ignore` only prevents that in some operations.
 */
export async function protectLocalFiles(root: string, from: string, to: string): Promise<void> {
  const added = (await git(root, ['diff', '--name-only', '-z', '--no-renames', '--diff-filter=A', from, to])).split('\0').filter(Boolean);
  const found = (await Promise.all(added.map((path) => obstacle(root, path)))).filter((item) => item !== null);
  if (!found.length) return;
  // What Git already tracks is safe: it is in a commit, or Git refuses by itself.
  const tracked = new Set((await git(root, ['ls-files', '-z'])).split('\0').map(nameKey));
  const folders = found.filter(({ folder }) => folder).map(({ path }) => path);
  const inside = folders.length ? (await git(root, ['ls-files', '--others', '-z', '--', ...folders])).split('\0').filter(Boolean) : [];
  const endangered = [...new Set([...found.filter(({ path, folder }) => !folder && !tracked.has(nameKey(path))).map(({ path }) => path), ...inside])];
  if (endangered.length) {
    throw new GitError(`Isto substituiria arquivos que só existem no projeto: ${endangered.join(', ')}. Mova-os ou renomeie-os antes.`);
  }
}

/** Brings the worktree's commits to the branch it came from. Never leaves a merge half done. */
export async function mergeWorktree({ path, branch, base, project }: Worktree): Promise<void> {
  if (!base) throw new GitError('Esta conversa não partiu de uma branch, por isso não há onde integrar.');
  const own = await currentBranch(path);
  if (own !== branch) {
    throw new GitError(`A cópia está em "${own ?? 'nenhuma branch'}", e não em "${branch}". Volte para ela antes de integrar, ou os commits ficariam de fora.`);
  }
  if (!(await isClean(path))) throw new GitError('Há alterações sem commit nesta conversa. Faça o commit antes de integrar.');
  const root = await repositoryRoot(project);
  if (!root) throw new GitError('A pasta do projeto não é mais um repositório Git.');
  const current = await currentBranch(root);
  if (current !== base) throw new GitError(`O projeto está em "${current ?? 'nenhuma branch'}". Mude para "${base}" antes de integrar.`);
  if (!(await isClean(root, '--untracked-files=no'))) {
    throw new GitError('O projeto tem alterações sem commit. Faça o commit ou guarde-as antes de integrar.');
  }
  await protectLocalFiles(root, 'HEAD', branch);
  try {
    await git(root, ['merge', '--no-edit', branch], SLOW);
  } catch (error) {
    const conflicts = (await git(root, ['diff', '--name-only', '--diff-filter=U']).catch(() => '')).trim().split('\n').filter(Boolean);
    await git(root, ['merge', '--abort']).catch(() => {});
    if (!conflicts.length) throw error;
    throw new GitError(`A integração foi desfeita por conflito em: ${conflicts.join(', ')}. Peça ao agente para trazer "${base}" para esta branch e resolver.`);
  }
}

export async function countPendingCommits({ path, base, branch }: Worktree): Promise<number> {
  return base ? Number(await git(path, ['rev-list', '--count', `${base}..${branch}`])) : 0;
}

/**
 * Windows keeps a folder locked for a moment after the programs running in it end. Git then
 * forgets the worktree but leaves the folder behind, so the rest is removed here. The caller
 * has already checked that nothing uncommitted is in it.
 */
async function removeFolder(root: string, path: string): Promise<void> {
  try {
    await git(root, ['worktree', 'remove', path], SLOW);
  } catch (error) {
    const listed = (await git(root, ['worktree', 'list', '--porcelain', '-z'])).split('\0');
    const known = listed.some((line) => line.startsWith('worktree ') && resolve(line.slice('worktree '.length)) === resolve(path));
    // Still a worktree: Git refused on purpose.
    if (known) throw error;
    await rm(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

export async function assertRemovable({ path }: Worktree): Promise<void> {
  if (!(await isClean(path))) throw new GitError('Há alterações sem commit nesta conversa. Faça o commit ou descarte-as antes de remover.');
  if ((await currentBranch(path)) === null && !(await git(path, ['branch', '--all', '--contains', 'HEAD', '--format=%(refname)'])).includes('refs/')) {
    throw new GitError('Há commits nesta conversa que não estão em nenhuma branch e seriam perdidos. Crie uma branch para eles antes de remover.');
  }
}

/** Files Git ignores, which removing the copy deletes too. Whole folders are listed as one. */
export async function listIgnored({ path }: Worktree): Promise<string[]> {
  const entries = (await git(path, ['status', '--porcelain', '-z', '--ignored'])).split('\0');
  return entries.filter((entry) => entry.startsWith('!! ')).map((entry) => entry.slice(3));
}

/** Removes the copy. Git refuses when work would be lost, and that refusal stands. */
export async function removeWorktree(worktree: Worktree): Promise<{ branchKept: boolean }> {
  const { path, branch, project } = worktree;
  const root = await repositoryRoot(project);
  if (!root) throw new GitError('A pasta do projeto não é mais um repositório Git.');
  await assertRemovable(worktree);
  await removeFolder(root, path);
  // `-d` keeps a branch with commits that were not merged anywhere.
  return git(root, ['branch', '-d', branch]).then(
    () => ({ branchKept: false }),
    () => ({ branchKept: true }),
  );
}
