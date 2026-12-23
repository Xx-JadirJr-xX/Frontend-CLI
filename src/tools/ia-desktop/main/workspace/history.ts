import type { CommitDetails, CommitFile, GitBranch, GitCommit, GitOverview, GitRef, GitStash } from '@tools/ia-desktop/shared/git';
import { emptyTree, git, GitError, KINDS, parseNumstat, repositoryRoot } from './git';
import { currentBranch } from './worktrees';

export async function requireRoot(cwd: string): Promise<string> {
  const root = await repositoryRoot(cwd);
  if (!root) throw new GitError('Esta pasta não é um repositório Git.');
  return root;
}

/** Commit ids reach Git as arguments, so nothing else is let through. */
export function assertSha(value: string): string {
  if (!/^[0-9a-f]{40,64}$/.test(value)) throw new GitError('Commit inválido.');
  return value;
}

const lines = (output: string) => output.split('\n').filter(Boolean);

const BRANCH_FIELDS = [
  '%(refname)',
  '%(HEAD)',
  '%(objectname)',
  '%(committerdate:unix)',
  '%(upstream:short)',
  '%(upstream:track,nobracket)',
  '%(worktreepath)',
  '%(symref)',
].join('%00');

export function parseBranches(output: string): GitBranch[] {
  return lines(output).flatMap((line) => {
    const [ref = '', head, sha = '', date, upstream, track = '', usedAt, symref] = line.split('\0');
    // `origin/HEAD` only repeats another branch.
    if (symref) return [];
    const remote = ref.startsWith('refs/remotes/');
    const current = head === '*';
    return [
      {
        ref,
        name: ref.replace(/^refs\/(heads|remotes)\//, ''),
        remote,
        current,
        sha,
        date: Number(date),
        upstream: upstream || null,
        gone: track === 'gone',
        ahead: Number(/ahead (\d+)/.exec(track)?.[1] ?? 0),
        behind: Number(/behind (\d+)/.exec(track)?.[1] ?? 0),
        usedAt: current ? null : usedAt || null,
      },
    ];
  });
}

export async function overview(cwd: string): Promise<GitOverview | null> {
  const root = await repositoryRoot(cwd);
  if (!root) return null;
  const [branch, head, refs, stashes, remotes] = await Promise.all([
    currentBranch(root),
    git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], { allowExit: [1] }),
    git(root, ['for-each-ref', '--sort=-committerdate', `--format=${BRANCH_FIELDS}`, 'refs/heads', 'refs/remotes']),
    git(root, ['stash', 'list', '-z', '--format=%H%x00%ct%x00%gs']),
    git(root, ['remote']),
  ]);
  return { root, branch, head: head.trim() || null, branches: parseBranches(refs), stashes: parseStashes(stashes), remotes: lines(remotes) };
}

export function parseStashes(output: string): GitStash[] {
  const fields = output.split('\0');
  const stashes: GitStash[] = [];
  for (let index = 0; index + 2 < fields.length; index += 3) {
    stashes.push({ sha: fields[index]!, date: Number(fields[index + 1]), message: fields[index + 2]!.replace(/^(?:WIP on|On) [^:]+: /, '') });
  }
  return stashes;
}

/** Reads the names Git attaches to a commit, written with `--decorate=full`. */
export function parseRefs(decoration: string): GitRef[] {
  return decoration
    .split(', ')
    .filter(Boolean)
    .flatMap((entry): GitRef[] => {
      const [, pointer, target] = /^(HEAD)(?: -> (.+))?$/.exec(entry) ?? [];
      if (pointer) return [{ kind: 'head', name: target?.replace('refs/heads/', '') ?? 'HEAD' }];
      if (entry.startsWith('tag: ')) return [{ kind: 'tag', name: entry.replace('tag: refs/tags/', '') }];
      if (entry.startsWith('refs/heads/')) return [{ kind: 'branch', name: entry.slice('refs/heads/'.length) }];
      if (entry.startsWith('refs/remotes/') && !entry.endsWith('/HEAD')) return [{ kind: 'remote', name: entry.slice('refs/remotes/'.length) }];
      return [];
    });
}

export async function commits(cwd: string, limit: number): Promise<GitCommit[]> {
  const root = await requireRoot(cwd);
  const head = await git(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], { allowExit: [1] });
  const output = await git(root, [
    'log',
    '-z',
    '--decorate=full',
    // Children always come before their parents, which the graph relies on.
    '--topo-order',
    `--max-count=${limit}`,
    '--format=%H%x1f%P%x1f%an%x1f%at%x1f%D%x1f%s',
    '--branches',
    '--remotes',
    '--tags',
    ...(head.trim() ? ['HEAD'] : []),
  ]);
  return output
    .split('\0')
    .filter(Boolean)
    .map((record) => {
      const [sha = '', parents = '', author = '', date, decoration = '', subject = ''] = record.split('\x1f');
      return { sha, parents: parents.split(' ').filter(Boolean), author, date: Number(date), subject, refs: parseRefs(decoration) };
    });
}

/** Reads `git diff --name-status -z`. */
export function parseNameStatus(output: string): Pick<CommitFile, 'path' | 'from' | 'kind'>[] {
  const fields = output.split('\0').filter(Boolean);
  const files: Pick<CommitFile, 'path' | 'from' | 'kind'>[] = [];
  for (let index = 0; index < fields.length; ) {
    const code = fields[index++]![0]!;
    const from = code === 'R' || code === 'C' ? fields[index++]! : null;
    files.push({ path: fields[index++]!, from: code === 'R' ? from : null, kind: KINDS[code] ?? 'update' });
  }
  return files;
}

const COMPARE = ['--no-ext-diff', '--no-textconv', '-M'];

export async function parentOf(root: string, sha: string): Promise<string> {
  const [, parent] = (await git(root, ['rev-list', '--parents', '--max-count=1', assertSha(sha)])).trim().split(' ');
  return parent ?? emptyTree(root);
}

export async function commitDetails(cwd: string, sha: string): Promise<CommitDetails> {
  const root = await requireRoot(cwd);
  const parent = await parentOf(root, sha);
  const [header, names, counts] = await Promise.all([
    git(root, ['log', '--max-count=1', '--format=%an%x00%ae%x00%at%x00%P%x00%B', sha]),
    git(root, ['diff', '--name-status', '-z', ...COMPARE, parent, sha]),
    git(root, ['diff', '--numstat', '-z', ...COMPARE, parent, sha]),
  ]);
  const [author = '', email = '', date, parents = '', message = ''] = header.split('\0');
  const stats = parseNumstat(counts);
  return {
    sha,
    author,
    email,
    date: Number(date),
    message: message.trim(),
    parents: parents.split(' ').filter(Boolean),
    files: parseNameStatus(names).map((file) => ({ ...file, ...(stats.get(file.path) ?? { added: 0, removed: 0 }) })),
  };
}

export async function commitFileDiff(cwd: string, sha: string, file: Pick<CommitFile, 'path' | 'from'>): Promise<string> {
  const root = await requireRoot(cwd);
  return git(root, ['diff', ...COMPARE, await parentOf(root, sha), sha, '--', ...(file.from ? [file.from] : []), file.path]);
}
