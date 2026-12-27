import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import type { OpenPull, PullInfo, PullSource } from '@platform/shared/pull';
import { patientRename } from '@platform/main/patient-file';

/** The first clone of a large repository takes this long. */
const LIMIT = 10 * 60_000;
const MAX_OUTPUT = 64 * 1024 * 1024;

function run(program: 'git' | 'gh', args: string[], { cwd, signal, allowExit = [] }: { cwd?: string; signal?: AbortSignal | undefined; allowExit?: number[] } = {}): Promise<string> {
  return new Promise((done, fail) => {
    execFile(program, args, { ...(cwd && { cwd }), ...(signal && { signal }), timeout: LIMIT, maxBuffer: MAX_OUTPUT, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' } }, (error, stdout, stderr) => {
      if (!error || (typeof error.code === 'number' && allowExit.includes(error.code))) return done(stdout);
      if (signal?.aborted) return fail(signal.reason as Error);
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fail(new Error(program === 'gh' ? 'O GitHub CLI (gh) não está instalado. Instale-o e entre na conta pelo terminal, com “gh auth login”.' : 'O Git não está instalado.'));
      fail(new Error(`${program} ${args.find((arg) => /^[a-z]/.test(arg)) ?? ''}: ${stderr.trim() || 'falhou sem dizer por quê.'}`));
    });
  });
}

/** Nothing that the repository brings is executed: no hooks, no monitors, no programs that check signatures. */
const git = (args: string[], options?: Parameters<typeof run>[2]) => run('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'log.showSignature=false', '-c', 'core.quotepath=false', '-c', 'core.longpaths=true', '-c', 'color.ui=false', ...args], options);

const lines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);
/** Names of files, exactly as they are: with `-z` Git neither quotes nor escapes them. */
const names = (text: string) => text.split('\0').filter(Boolean);

const view = z.object({
  title: z.string(),
  body: z.string().nullish(),
  author: z.object({ login: z.string() }).nullish(),
  baseRefName: z.string(),
  headRefName: z.string(),
  baseRefOid: z.string(),
  headRefOid: z.string(),
  isCrossRepository: z.boolean().nullish(),
  statusCheckRollup: z.array(z.looseObject({ name: z.string().nullish(), context: z.string().nullish(), conclusion: z.string().nullish(), state: z.string().nullish(), status: z.string().nullish() })).nullish(),
});
type Head = Pick<PullInfo, 'title' | 'body' | 'author' | 'baseRef' | 'headRef' | 'baseSha' | 'headSha' | 'checks' | 'fork'>;

/** What `gh pr view` says. */
export function readView(text: string): Head {
  const { title, body, author, baseRefName, headRefName, baseRefOid, headRefOid, isCrossRepository, statusCheckRollup } = view.parse(JSON.parse(text));
  return {
    title,
    body: body ?? '',
    author: author?.login ?? '',
    baseRef: baseRefName,
    headRef: headRefName,
    baseSha: baseRefOid,
    headSha: headRefOid,
    checks: (statusCheckRollup ?? []).map((check) => ({ name: check.name ?? check.context ?? '', state: check.conclusion || check.state || check.status || '' })),
    ...(isCrossRepository && { fork: true }),
  };
}

/** A name of a folder for a repository, that no other one gets. */
const folderOf = (name: string) => `${name.replace(/[^\w.-]/g, (char) => `~${char.charCodeAt(0).toString(16)}`)}.git`;

/** Copies it under another name first, so one that was interrupted is never taken for a whole one. */
async function clone(folder: string, copy: (draft: string) => Promise<unknown>): Promise<void> {
  if (existsSync(folder)) return;
  const draft = `${folder}.${randomUUID().slice(0, 8)}`;
  try {
    await copy(draft);
    await patientRename(draft, folder);
  } catch (error) {
    await rm(draft, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

/**
 * The code of a pull request, read from a copy that has no files checked out. The folder where the
 * user works is never touched, and nothing here can reach outside of the repository.
 */
export class Repository {
  private constructor(
    private readonly folder: string,
    readonly info: PullInfo,
    /** Of the review that reads it. */
    private readonly signal: AbortSignal | undefined,
  ) {}

  /** `clones` is where the copies are kept, one for each repository. */
  static async open(source: PullSource, clones: string, say: (text: string) => void, signal?: AbortSignal): Promise<Repository> {
    await mkdir(clones, { recursive: true });
    const { folder, head } = await (source.kind === 'github' ? fromGitHub(source, clones, say, signal) : fromFolder(source, clones, say, signal));
    // Against where the branch began, as GitHub does.
    const baseSha = (await git(['merge-base', head.baseSha, head.headSha], { cwd: folder, signal })).trim();
    const range = [baseSha, head.headSha];
    const files = names(await git(['diff', '--name-only', '-z', ...range], { cwd: folder, signal }));
    if (!files.length) throw new Error('Não há diferença entre a base e o branch.');
    const counts = lines(await git(['diff', '--numstat', ...range], { cwd: folder, signal })).map((line) => line.split('\t'));
    const sum = (at: number) => counts.reduce((total, parts) => total + (Number(parts[at]) || 0), 0);
    return new Repository(folder, { ...head, baseSha, files, additions: sum(0), deletions: sum(1) }, signal);
  }

  private readonly at = (before: boolean) => (before ? this.info.baseSha : this.info.headSha);

  /**
   * Puts the files of the pull request in a folder, to be compiled. Whoever asks for it deletes the folder
   * afterwards. It is not interrupted halfway, so nothing is written there after that.
   */
  async checkout(folder: string): Promise<void> {
    this.signal?.throwIfAborted();
    // Git still knows the ones that were deleted.
    await git(['worktree', 'prune'], { cwd: this.folder });
    await git(['worktree', 'add', '--detach', '--force', folder, this.info.headSha], { cwd: this.folder });
  }

  diff(file?: string): Promise<string> {
    return git(['--literal-pathspecs', 'diff', '--no-ext-diff', '--no-textconv', '-M', this.info.baseSha, this.info.headSha, ...(file ? ['--', file] : [])], { cwd: this.folder, signal: this.signal });
  }

  /** `before` reads it as it was without the pull request. */
  async read(file: string, before = false): Promise<string> {
    const text = await git(['show', '--no-textconv', `${this.at(before)}:${file}`], { cwd: this.folder, signal: this.signal }).catch(() => {
      this.signal?.throwIfAborted();
      throw new Error(`Não existe ${file} ${before ? 'antes desta PR' : 'nesta PR'}.`);
    });
    if (text.includes('\0')) throw new Error(`${file} não é um arquivo de texto.`);
    return text;
  }

  async files(folder = ''): Promise<string[]> {
    return names(await git(['--literal-pathspecs', 'ls-tree', '-r', '--name-only', '-z', this.at(false), ...(folder ? ['--', `${folder.replace(/\/+$/, '')}/`] : [])], { cwd: this.folder, signal: this.signal }));
  }

  /** The lines that have these words, as `file:line:text`. */
  async search(text: string, folder = ''): Promise<string[]> {
    const sha = this.at(false);
    // 1 is how it says that there is nothing.
    const found = await git(['--literal-pathspecs', 'grep', '--no-textconv', '-n', '-I', '-i', '-F', '-e', text, sha, ...(folder ? ['--', folder] : [])], { cwd: this.folder, signal: this.signal, allowExit: [1] });
    return found.split('\n').filter(Boolean).map((line) => line.slice(sha.length + 1));
  }
}

const listed = z.array(z.object({ number: z.number(), title: z.string(), headRefName: z.string(), additions: z.number(), deletions: z.number() }));
/** The pull requests of a repository of GitHub that wait for someone. */
export async function openPulls(repo: string): Promise<OpenPull[]> {
  const found = listed.parse(JSON.parse(await run('gh', ['pr', 'list', '-R', repo, '--limit', '50', '--json', 'number,title,headRefName,additions,deletions'])));
  return found.map(({ headRefName, ...pull }) => ({ ...pull, branch: headRefName }));
}

async function fromGitHub({ repo, number }: Extract<PullSource, { kind: 'github' }>, clones: string, say: (text: string) => void, signal?: AbortSignal): Promise<{ folder: string; head: Head }> {
  say(`Lendo ${repo}#${number} no GitHub`);
  const head = readView(await run('gh', ['pr', 'view', String(number), '-R', repo, '--json', 'title,body,author,baseRefName,headRefName,baseRefOid,headRefOid,isCrossRepository,statusCheckRollup'], { signal }));
  const folder = join(clones, folderOf(repo));
  await clone(folder, (draft) => {
    say('Copiando o repositório, só na primeira vez');
    return run('gh', ['repo', 'clone', repo, draft, '--', '--bare'], { signal });
  });
  say('Buscando os commits da PR');
  const url = (await git(['remote', 'get-url', 'origin'], { cwd: folder, signal })).trim();
  // Git asks the GitHub CLI for the sign-in of the user, and it never passes by here.
  await git(['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', 'fetch', '--force', '--no-tags', url, `+refs/heads/${head.baseRef}:refs/review/base-${number}`, `+refs/pull/${number}/head:refs/review/pull-${number}`], { cwd: folder, signal });
  return { folder, head };
}

async function fromFolder({ path, base, head: branch }: Extract<PullSource, { kind: 'local' }>, clones: string, say: (text: string) => void, signal?: AbortSignal): Promise<{ folder: string; head: Head }> {
  say(`Lendo ${branch} em ${basename(path)}`);
  const read = (args: string[]) => git(args, { cwd: path, signal });
  const commit = (name: string) =>
    read(['rev-parse', '--verify', '--quiet', '--end-of-options', `${name}^{commit}`]).then(
      (sha) => sha.trim(),
      () => {
        signal?.throwIfAborted();
        throw new Error(`Não há o branch “${name}” em ${path}.`);
      },
    );
  const [baseSha, headSha] = [await commit(base), await commit(branch)];
  const [title = '', author = ''] = (await read(['log', '-1', '--format=%s%n%an', headSha])).split('\n');
  const body = (await read(['log', '--format=- %s%n%b', `${baseSha}..${headSha}`])).trim();
  // It may be a folder inside of the repository.
  const root = resolve(path, (await read(['rev-parse', '--show-toplevel'])).trim());
  const folder = join(clones, folderOf(root));
  await clone(folder, (draft) => git(['clone', '--bare', '--no-hardlinks', root, draft], { signal }));
  await git(['fetch', '--force', '--no-tags', root, `+${baseSha}:refs/review/base`, `+${headSha}:refs/review/head`], { cwd: folder, signal });
  return { folder, head: { title, body, author, baseRef: base, headRef: branch, baseSha, headSha, checks: [] } };
}

/** Puts the report in the pull request, where everyone who sees it can read. */
export const comment = ({ repo, number }: Extract<PullSource, { kind: 'github' }>, file: string) => run('gh', ['pr', 'comment', String(number), '-R', repo, '--body-file', file]);
