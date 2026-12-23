import { randomBytes } from 'node:crypto';
import { mkdir, realpath, rm } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import type { Worktree } from '@shared/workspace';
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
  const base = (await git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { allowExit: [1] })).trim() || null;
  const name = `${slug(title)}-${randomBytes(3).toString('hex')}`;
  const branch = `dueto/${name}`;
  const path = join(home, basename(root), name);
  await mkdir(dirname(path), { recursive: true });
  await git(root, ['worktree', 'add', '-b', branch, path, 'HEAD'], SLOW);
  // The project may be a folder inside the repository.
  const inside = relative(await realpath(root), await realpath(project));
  return { path, cwd: join(path, inside), branch, base, project };
}

const isClean = async (cwd: string, ...options: string[]) => (await git(cwd, ['status', '--porcelain', ...options])).trim() === '';

export async function commitAll(cwd: string, message: string): Promise<void> {
  const root = await repositoryRoot(cwd);
  if (!root) throw new GitError('Esta pasta não é um repositório Git.');
  await git(root, ['add', '--all'], SLOW);
  await git(root, ['commit', '--message', message], SLOW);
}

/** Brings the worktree's commits to the branch it came from. Never leaves a merge half done. */
export async function mergeWorktree({ path, branch, base, project }: Worktree): Promise<void> {
  if (!base) throw new GitError('Esta conversa não partiu de uma branch, por isso não há onde integrar.');
  if (!(await isClean(path))) throw new GitError('Há alterações sem commit nesta conversa. Faça o commit antes de integrar.');
  const root = await repositoryRoot(project);
  if (!root) throw new GitError('A pasta do projeto não é mais um repositório Git.');
  const current = (await git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'], { allowExit: [1] })).trim();
  if (current !== base) throw new GitError(`O projeto está em "${current || 'nenhuma branch'}". Mude para "${base}" antes de integrar.`);
  if (!(await isClean(root, '--untracked-files=no'))) {
    throw new GitError('O projeto tem alterações sem commit. Faça o commit ou guarde-as antes de integrar.');
  }
  try {
    await git(root, ['merge', '--no-edit', branch], SLOW);
  } catch (error) {
    const conflicts = (await git(root, ['diff', '--name-only', '--diff-filter=U']).catch(() => '')).trim().split('\n').filter(Boolean);
    await git(root, ['merge', '--abort']).catch(() => {});
    if (!conflicts.length) throw error;
    throw new GitError(`A integração foi desfeita por conflito em: ${conflicts.join(', ')}. Peça ao agente para trazer "${base}" para esta branch e resolver.`);
  }
}

export async function countPendingCommits({ path, base }: Worktree): Promise<number> {
  return base ? Number(await git(path, ['rev-list', '--count', `${base}..HEAD`])) : 0;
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
