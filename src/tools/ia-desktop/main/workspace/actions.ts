import { copyFile, rename, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ChangedFile } from '@tools/ia-desktop/shared/workspace';
import { git, GitError } from './git';
import { assertSha, requireRoot } from './history';
import { currentBranch, protectLocalFiles } from './worktrees';

/** Hooks and the network can take a while. */
export const SLOW = { timeout: 5 * 60_000 };

export async function assertBranchName(root: string, name: string): Promise<string> {
  const valid = await git(root, ['check-ref-format', '--branch', name]).then(
    (output) => output.trim() === name,
    () => false,
  );
  if (!valid) throw new GitError(`"${name}" não pode ser o nome de uma branch.`);
  return name;
}

/** Commits the chosen files as they are on disk and leaves everything else as it was. */
export async function commitFiles(cwd: string, message: string, files: Pick<ChangedFile, 'path' | 'from'>[]): Promise<void> {
  const root = await requireRoot(cwd);
  const paths = [...new Set(files.flatMap(({ path, from }) => (from ? [from, path] : [path])))];
  if (!paths.length) throw new GitError('Escolha pelo menos um arquivo para o commit.');
  // New files have to enter the index first. If a hook then refuses the commit, what the user
  // had prepared there comes back.
  const index = resolve(root, (await git(root, ['rev-parse', '--git-path', 'index'])).trim());
  const backup = `${index}.ia-desktop`;
  const hadIndex = await copyFile(index, backup).then(() => true, () => false);
  try {
    // Unlike `git add`, this accepts a file that is gone from both the disk and the index.
    await git(root, ['update-index', '--add', '--remove', '-z', '--stdin'], { ...SLOW, input: paths.map((path) => `${path}\0`).join('') });
    await git(root, ['commit', '--only', '--message', message, '--pathspec-from-file=-', '--pathspec-file-nul'], { ...SLOW, input: paths.join('\0') });
  } catch (error) {
    if (hadIndex) await rename(backup, index);
    else await rm(index, { force: true });
    throw error;
  }
  await rm(backup, { force: true });
}

export async function createBranch(cwd: string, name: string, start: string, checkout: boolean): Promise<void> {
  const root = await requireRoot(cwd);
  await assertBranchName(root, name);
  assertSha(start);
  if (checkout) await protectLocalFiles(root, 'HEAD', start);
  await git(root, checkout ? ['switch', '--no-track', '--create', name, start] : ['branch', '--no-track', name, start], SLOW);
}

/** Moves to a branch. For one that exists only on the server, creates the local branch that follows it. */
export async function switchBranch(cwd: string, name: string, remote: boolean): Promise<void> {
  const root = await requireRoot(cwd);
  await assertBranchName(root, name);
  if (!remote) {
    await protectLocalFiles(root, 'HEAD', `refs/heads/${name}`);
    await git(root, ['switch', '--no-guess', name], SLOW);
    return;
  }
  const owner = (await git(root, ['remote'])).split('\n').filter((item) => item && name.startsWith(`${item}/`)).sort((a, b) => b.length - a.length)[0];
  if (!owner) throw new GitError(`Não encontrei o servidor da branch "${name}".`);
  const local = name.slice(owner.length + 1);
  const [found] = (await git(root, ['for-each-ref', '--format=%(refname) %(upstream:short)', `refs/heads/${local}`])).split('\n').filter((line) => line.startsWith(`refs/heads/${local} `));
  const known = found !== undefined;
  const follows = found?.split(' ')[1];
  if (known && follows !== name) {
    throw new GitError(`Já existe uma branch "${local}" aqui, que ${follows ? `segue "${follows}"` : 'não segue nenhuma do servidor'}. Para trabalhar em "${name}", crie uma branch com outro nome a partir do último commit dela.`);
  }
  await protectLocalFiles(root, 'HEAD', known ? `refs/heads/${local}` : `refs/remotes/${name}`);
  await git(root, known ? ['switch', '--no-guess', local] : ['switch', '--create', local, '--track', `refs/remotes/${name}`], SLOW);
}

/** Returns false, and keeps the branch, when it has commits that exist nowhere else. */
export async function deleteBranch(cwd: string, name: string, force: boolean): Promise<boolean> {
  const root = await requireRoot(cwd);
  await assertBranchName(root, name);
  try {
    await git(root, ['branch', force ? '-D' : '-d', name]);
    return true;
  } catch (error) {
    if (!force && error instanceof GitError && /not fully merged/.test(error.message)) return false;
    throw error;
  }
}

/** Turns the most common refusals of a server into something the user can act on. */
export function explain(error: unknown): never {
  if (error instanceof GitError) {
    const { message } = error;
    if (/could not read Username|Authentication failed|Permission denied|terminal prompts disabled/i.test(message)) {
      throw new GitError(`O servidor não aceitou o seu acesso. Confira o login do Git no terminal.\n${message}`);
    }
  }
  throw error;
}

export async function fetchAll(cwd: string): Promise<void> {
  await git(await requireRoot(cwd), ['fetch', '--all', '--prune', '--quiet'], SLOW).catch(explain);
}

/** Only moves forward. Returns false, changing nothing, when both sides have new commits. */
export async function pull(cwd: string): Promise<boolean> {
  const root = await requireRoot(cwd);
  await git(root, ['fetch', '--quiet'], SLOW).catch(explain);
  const [ahead, behind] = (await git(root, ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'])).trim().split(/\s+/).map(Number);
  if (ahead && behind) return false;
  await protectLocalFiles(root, 'HEAD', '@{upstream}');
  await git(root, ['merge', '--ff-only', '--quiet', '@{upstream}'], SLOW);
  return true;
}

/** Returns false when the server has commits this copy lacks. Nothing is ever forced here. */
export async function push(cwd: string): Promise<boolean> {
  const root = await requireRoot(cwd);
  const branch = await currentBranch(root);
  if (!branch) throw new GitError('Você não está em uma branch, por isso não há o que enviar.');
  const read = (key: string) => git(root, ['config', '--get', key], { allowExit: [1] }).then((value) => value.trim());
  const [remote, target] = await Promise.all([read(`branch.${branch}.remote`), read(`branch.${branch}.merge`)]);
  if (remote && remote !== '.' && target) {
    // Names both ends, so `push.default` cannot send the branch somewhere else.
    return send(root, [remote, `refs/heads/${branch}:${target}`]);
  }
  const remotes = (await git(root, ['remote'])).split('\n').filter(Boolean);
  const chosen = remotes.includes('origin') ? 'origin' : remotes[0];
  if (!chosen) throw new GitError('Este repositório não tem um servidor configurado.');
  if (await send(root, ['--set-upstream', chosen, `refs/heads/${branch}:refs/heads/${branch}`])) return true;
  // The server already has a branch of this name. Following it, as publishing would have
  // set up, is what lets the user pull from it or replace it.
  await git(root, ['fetch', '--quiet', chosen], SLOW).catch(explain);
  await git(root, ['branch', `--set-upstream-to=refs/remotes/${chosen}/${branch}`, branch]);
  return false;
}

const send = (root: string, args: string[]) =>
  git(root, ['push', '--quiet', ...args], SLOW).then(
    () => true,
    (error: unknown) => (error instanceof GitError && /\((?:non-fast-forward|fetch first)\)/.test(error.message) ? false : explain(error)),
  );

export async function saveStash(cwd: string, message: string): Promise<void> {
  const root = await requireRoot(cwd);
  const output = await git(root, ['stash', 'push', '--include-untracked', ...(message ? ['--message', message] : [])], SLOW);
  if (/No local changes/i.test(output)) throw new GitError('Não há alterações para guardar.');
}

export async function conflictedFiles(root: string): Promise<string[]> {
  return (await git(root, ['diff', '--name-only', '-z', '--diff-filter=U'])).split('\0').filter(Boolean);
}

/** Finds a stash by its commit: its number changes whenever another one comes or goes. */
async function stashName(root: string, sha: string): Promise<string> {
  const index = (await git(root, ['stash', 'list', '--format=%H'])).split('\n').indexOf(assertSha(sha));
  if (index < 0) throw new GitError('Estas alterações guardadas não existem mais.');
  return `stash@{${index}}`;
}

/** Puts the changes back. When they conflict, the stash is kept. */
export async function restoreStash(cwd: string, sha: string): Promise<void> {
  const root = await requireRoot(cwd);
  await git(root, ['stash', 'pop', '--quiet', await stashName(root, sha)], SLOW).catch(async (error: unknown) => {
    if ((await conflictedFiles(root)).length) {
      throw new GitError('As alterações voltaram com conflitos. Elas continuam guardadas, para o caso de você querer recomeçar.');
    }
    throw error;
  });
}

export async function dropStash(cwd: string, sha: string): Promise<void> {
  const root = await requireRoot(cwd);
  await git(root, ['stash', 'drop', '--quiet', await stashName(root, sha)]);
}
