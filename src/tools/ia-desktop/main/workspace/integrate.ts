import { readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { DEFAULT_MARKER } from '@tools/ia-desktop/shared/conflict';
import type { ConflictFile, ConflictText, GitOperation, GitProgress, GitState, Outcome, UndoPoint } from '@tools/ia-desktop/shared/git';
import { explain, SLOW } from './actions';
import { insideProject } from './files';
import { git, GitError } from './git';
import { assertSha, parentOf, requireRoot } from './history';
import { currentBranch, exists, isClean, protectLocalFiles } from './worktrees';

const headOf = async (root: string) => (await git(root, ['rev-parse', '--verify', 'HEAD'])).trim();

/** Files inside `.git`, which lives elsewhere for a worktree. */
async function gitPaths(root: string, names: string[]): Promise<string[]> {
  const output = await git(root, ['rev-parse', ...names.flatMap((name) => ['--git-path', name])]);
  return output.trim().split('\n').map((path) => resolve(root, path));
}

const MARKS: [string, GitOperation][] = [
  // While rebasing, Git also leaves the marks of the commit it is applying.
  ['rebase-merge', 'rebase'],
  ['rebase-apply', 'rebase'],
  ['MERGE_HEAD', 'merge'],
  ['CHERRY_PICK_HEAD', 'cherry-pick'],
  ['REVERT_HEAD', 'revert'],
];

export async function currentOperation(root: string): Promise<GitOperation | null> {
  const present = await Promise.all((await gitPaths(root, MARKS.map(([name]) => name))).map(exists));
  return MARKS[present.indexOf(true)]?.[1] ?? null;
}

/** Reads `git ls-files --unmerged -z`: one record per version of each conflicted file. */
export function parseUnmerged(output: string): ConflictFile[] {
  const files = new Map<string, ConflictFile>();
  for (const record of output.split('\0').filter(Boolean)) {
    const [, stage, path] = /^\d+ [0-9a-f]+ ([123])\t([\s\S]+)$/.exec(record) ?? [];
    if (!path) continue;
    const file = files.get(path) ?? { path, ours: false, theirs: false };
    if (stage === '2') file.ours = true;
    if (stage === '3') file.theirs = true;
    files.set(path, file);
  }
  return [...files.values()];
}

async function progress(root: string): Promise<GitProgress | null> {
  const [operation, unmerged] = await Promise.all([currentOperation(root), git(root, ['ls-files', '--unmerged', '-z'])]);
  const conflicts = parseUnmerged(unmerged);
  // Restoring a stash leaves conflicts without an operation to continue.
  return operation || conflicts.length ? { operation, conflicts } : null;
}

type UndoRecord = Pick<UndoPoint, 'label'> & { branch: string; before: string; after: string };

/** The operation under way is kept apart from the last finished one, which stays undoable if this comes to nothing. */
const RECORDS = { pending: 'ia-desktop-pending.json', undo: 'ia-desktop-undo.json' };

const recordFile = async (root: string, kind: keyof typeof RECORDS) => (await gitPaths(root, [RECORDS[kind]]))[0]!;

const forget = async (root: string, kind: keyof typeof RECORDS) => rm(await recordFile(root, kind), { force: true });

async function readRecord(root: string, kind: keyof typeof RECORDS): Promise<UndoRecord | null> {
  try {
    return JSON.parse(await readFile(await recordFile(root, kind), 'utf8')) as UndoRecord;
  } catch {
    return null;
  }
}

/** The last operation can be undone only while nothing was built on top of it. */
async function undoPoint(root: string): Promise<{ record: UndoRecord; published: boolean } | null> {
  const record = await readRecord(root, 'undo');
  if (!record) return null;
  const [branch, head] = await Promise.all([currentBranch(root), headOf(root).catch(() => null)]);
  if (branch !== record.branch || head !== record.after) return null;
  const holders = await git(root, ['branch', '--remotes', '--contains', record.after, '--format=%(refname)']);
  return { record, published: holders.trim() !== '' };
}

export async function state(cwd: string): Promise<GitState> {
  const root = await requireRoot(cwd);
  const [current, undo] = await Promise.all([progress(root), undoPoint(root)]);
  return { progress: current, undo: undo && !current ? { label: undo.record.label, published: undo.published } : null };
}

interface Attempt {
  label: string;
  args: string[];
  /** The files this brings, as the way from one commit to another. */
  from: string;
  to: string;
}

/** Runs an operation that may stop halfway for the user to settle conflicts. */
async function attempt(root: string, { label, args, from, to }: Attempt): Promise<Outcome> {
  if (await currentOperation(root)) throw new GitError('Já há uma operação em andamento. Conclua ou cancele antes de começar outra.');
  const branch = await currentBranch(root);
  if (!branch) throw new GitError('Você não está em uma branch. Vá para uma, ou crie, antes de continuar.');
  if (!(await isClean(root, '--untracked-files=no'))) {
    throw new GitError('Há alterações sem commit. Faça o commit ou guarde-as antes de continuar.');
  }
  await protectLocalFiles(root, from, to);
  const before = await headOf(root);
  await writeFile(await recordFile(root, 'pending'), JSON.stringify({ branch, label, before, after: before } satisfies UndoRecord));
  return settle(root, () => git(root, args, SLOW));
}

async function settle(root: string, run: () => Promise<unknown>): Promise<Outcome> {
  try {
    await run();
  } catch (error) {
    const current = await progress(root);
    if (!current?.operation) throw error;
    // Everything in this commit is already here, and Git asks what to do with the empty rest.
    if (!current.conflicts.length && ['cherry-pick', 'revert'].includes(current.operation) && (await isClean(root, '--untracked-files=no'))) {
      await git(root, [current.operation, '--skip'], SLOW);
      return 'nothing';
    }
    // Stopping for conflicts is part of the work, not a failure. Anything else is.
    if (!current.conflicts.length) throw error;
    return 'conflict';
  }
  if (await currentOperation(root)) return 'conflict';
  const record = await readRecord(root, 'pending');
  await forget(root, 'pending');
  const after = await headOf(root);
  if (record?.before === after) return 'nothing';
  if (record) await writeFile(await recordFile(root, 'undo'), JSON.stringify({ ...record, after }));
  return 'done';
}

/** The commit a branch points to. Only full names are taken: a short one could be a tag's, or an option. */
async function commitOf(root: string, ref: string): Promise<string> {
  if (!/^refs\/(heads|remotes)\//.test(ref)) throw new GitError(`Não encontrei "${ref}".`);
  const found = await git(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`], { allowExit: [1] });
  if (!found.trim()) throw new GitError(`Não encontrei "${ref}".`);
  return found.trim();
}

const shortName = (ref: string) => ref.replace(/^refs\/(heads|remotes)\//, '');

export async function merge(cwd: string, ref: string): Promise<Outcome> {
  const root = await requireRoot(cwd);
  const to = await commitOf(root, ref);
  // Git would write the full name.
  const message = `Merge ${ref.startsWith('refs/remotes/') ? 'remote-tracking ' : ''}branch '${shortName(ref)}'`;
  return attempt(root, { label: `merge de ${shortName(ref)}`, args: ['merge', '--message', message, ref], from: 'HEAD', to });
}

export async function rebase(cwd: string, onto: string): Promise<Outcome> {
  const root = await requireRoot(cwd);
  return attempt(root, { label: `rebase sobre ${shortName(onto)}`, args: ['rebase', onto], from: 'HEAD', to: await commitOf(root, onto) });
}

/** A merge has two parents, and Git asks which one the change is measured from. */
async function mainline(root: string, sha: string): Promise<string[]> {
  const parents = (await git(root, ['rev-list', '--parents', '--max-count=1', assertSha(sha)])).trim().split(' ').slice(1);
  return parents.length > 1 ? ['--mainline', '1'] : [];
}

export async function cherryPick(cwd: string, sha: string): Promise<Outcome> {
  const root = await requireRoot(cwd);
  const options = await mainline(root, sha);
  return attempt(root, { label: `cherry-pick de ${sha.slice(0, 7)}`, args: ['cherry-pick', ...options, sha], from: await parentOf(root, sha), to: sha });
}

export async function revert(cwd: string, sha: string): Promise<Outcome> {
  const root = await requireRoot(cwd);
  const options = await mainline(root, sha);
  return attempt(root, { label: `reversão de ${sha.slice(0, 7)}`, args: ['revert', '--no-edit', ...options, sha], from: sha, to: await parentOf(root, sha) });
}

/** For when both sides have new commits. */
export async function pullDiverged(cwd: string, how: 'merge' | 'rebase'): Promise<Outcome> {
  const root = await requireRoot(cwd);
  await git(root, ['fetch', '--quiet'], SLOW).catch(explain);
  const upstream = (await git(root, ['rev-parse', '--symbolic-full-name', '@{upstream}'])).trim();
  return how === 'merge' ? merge(cwd, upstream) : rebase(cwd, upstream);
}

/**
 * Replaces the branch on the server, after a rebase for instance. Git refuses when
 * the server has commits this copy has never incorporated.
 */
export async function pushReplacing(cwd: string): Promise<void> {
  const root = await requireRoot(cwd);
  const branch = await currentBranch(root);
  const read = (key: string) => git(root, ['config', '--get', `branch.${branch}.${key}`], { allowExit: [1] }).then((value) => value.trim());
  const [remote, target] = await Promise.all([read('remote'), read('merge')]);
  if (!branch || !remote || !target) throw new GitError('Esta branch ainda não está no servidor.');
  await git(root, ['push', '--quiet', `--force-with-lease=${target}`, '--force-if-includes', remote, `refs/heads/${branch}:${target}`], SLOW).catch((error: unknown) => {
    if (error instanceof GitError && /stale info|remote ref updated since checkout/.test(error.message)) {
      throw new GitError('O servidor tem commits que você ainda não incorporou, e substituí-los apagaria o trabalho de alguém. Faça o fetch e veja o que mudou.');
    }
    return explain(error);
  });
}

export async function continueOperation(cwd: string): Promise<Outcome> {
  const root = await requireRoot(cwd);
  const current = await progress(root);
  if (!current?.operation) throw new GitError('Não há operação em andamento.');
  if (current.conflicts.length) throw new GitError(`Ainda há conflito em: ${current.conflicts.map(({ path }) => path).join(', ')}.`);
  const args = current.operation === 'merge' ? ['commit', '--no-edit'] : [current.operation, '--continue'];
  return settle(root, () => git(root, args, SLOW));
}

/** Leaves out the commit that is being applied. */
export async function skipCommit(cwd: string): Promise<Outcome> {
  const root = await requireRoot(cwd);
  const operation = await currentOperation(root);
  if (!operation || operation === 'merge') throw new GitError('Não há commit para pular.');
  return settle(root, () => git(root, [operation, '--skip'], SLOW));
}

export async function abortOperation(cwd: string): Promise<void> {
  const root = await requireRoot(cwd);
  const operation = await currentOperation(root);
  if (!operation) throw new GitError('Não há operação em andamento.');
  await git(root, [operation, '--abort'], SLOW);
  await forget(root, 'pending');
}

export async function undo(cwd: string): Promise<void> {
  const root = await requireRoot(cwd);
  if (await currentOperation(root)) throw new GitError('Há uma operação em andamento. Conclua ou cancele antes de desfazer.');
  const point = await undoPoint(root);
  if (!point) throw new GitError('Já há algo novo depois da última operação, por isso ela não pode mais ser desfeita aqui.');
  if (!(await isClean(root, '--untracked-files=no'))) {
    throw new GitError('Há alterações sem commit. Faça o commit ou guarde-as antes de desfazer.');
  }
  await protectLocalFiles(root, 'HEAD', point.record.before);
  await git(root, ['reset', '--keep', assertSha(point.record.before)], SLOW);
  await forget(root, 'undo');
}

const MAX_CONFLICT = 2_000_000;

async function conflictAt(root: string, path: string): Promise<ConflictFile> {
  const file = parseUnmerged(await git(root, ['ls-files', '--unmerged', '-z', '--', path])).find((entry) => entry.path === path);
  if (!file) throw new GitError(`"${path}" não está mais em conflito.`);
  return file;
}

/** The file with Git's marks in it, or null when it cannot be settled line by line. */
export async function readConflict(cwd: string, path: string): Promise<ConflictText | null> {
  const root = await requireRoot(cwd);
  const file = await conflictAt(root, path);
  if (!file.ours || !file.theirs) return null;
  const content = await readFile(await insideProject(root, path));
  if (content.length > MAX_CONFLICT || content.includes(0)) return null;
  const text = content.toString('utf8');
  // In another encoding, saving it back would damage every accent in the file.
  if (!Buffer.from(text).equals(content)) return null;
  const [, , width] = (await git(root, ['check-attr', '-z', 'conflict-marker-size', '--', path])).split('\0');
  return { text, markerSize: Number(width) || DEFAULT_MARKER };
}

/** Writes the settled file. `original` is what the user was looking at when choosing. */
export async function resolveConflict(cwd: string, path: string, original: string, content: string): Promise<void> {
  const root = await requireRoot(cwd);
  await conflictAt(root, path);
  const target = await insideProject(root, path);
  if ((await readFile(target, 'utf8')) !== original) {
    throw new GitError(`"${path}" mudou enquanto você escolhia. Confira a versão atual e escolha de novo.`);
  }
  if (content !== original) await writeFile(target, content);
  await git(root, ['add', '--', path]);
}

/** Keeps one side whole. When that side deleted the file, it is deleted. */
export async function takeSide(cwd: string, path: string, side: 'ours' | 'theirs'): Promise<void> {
  const root = await requireRoot(cwd);
  const file = await conflictAt(root, path);
  // The parent has to be inside the project; the file itself may be gone.
  if (await exists(dirname(join(root, path)))) await insideProject(root, dirname(path));
  if (!file[side]) {
    await git(root, ['rm', '--quiet', '--force', '--', path]);
    return;
  }
  await git(root, ['checkout', `--${side}`, '--', path]);
  await git(root, ['add', '--', path]);
}
