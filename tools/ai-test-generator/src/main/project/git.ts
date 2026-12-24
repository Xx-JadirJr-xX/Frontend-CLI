import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';
import type { ChangedFile } from '@tool/shared/suite';
import { isSecretFile } from './names';

/** By its whole path: with only its name, Windows would look in the project's folder first. */
function gitProgram(): string {
  const key = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH');
  const folders = ((key && process.env[key]) ?? '').split(delimiter).map((folder) => folder.trim().replace(/^"|"$/g, ''));
  const found = folders.filter((folder) => isAbsolute(folder)).map((folder) => join(folder, process.platform === 'win32' ? 'git.exe' : 'git')).find((file) => existsSync(file));
  if (!found) throw new Error('O Git não foi encontrado nesta máquina.');
  return found;
}

/** Settings of the repository that would run other programs are off, and paths are names, not patterns. */
const SAFE = ['--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', '-c', 'color.ui=false'];

function git(cwd: string, args: string[], input?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LANGUAGE: 'en' };
    const child = execFile(gitProgram(), [...SAFE, ...args], { cwd, timeout: 30_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true, env }, (error, stdout, stderr) => {
      if (error) reject(new Error(error.killed ? 'O Git demorou demais e foi interrompido.' : stderr.trim() || error.message));
      else resolve(stdout);
    });
    child.stdin!.on('error', () => {});
    child.stdin!.end(input);
  });
}

const listed = (output: string) => output.split('\0').filter(Boolean);

/** Fails when Git is missing or refuses the folder, which the user should know. */
export async function isRepository(cwd: string): Promise<boolean> {
  return git(cwd, ['rev-parse', '--is-inside-work-tree']).then(
    (answer) => answer.trim() === 'true',
    (error: Error) => {
      if (/not a git repository/i.test(error.message)) return false;
      throw error;
    },
  );
}

/** The files of the folder, without what Git ignores and what is no longer on the disk. */
export async function listFiles(cwd: string): Promise<string[]> {
  const [files, deleted] = await Promise.all([git(cwd, ['ls-files', '--cached', '--others', '--exclude-standard', '--deduplicate', '-z']), git(cwd, ['ls-files', '--deleted', '-z'])]);
  const gone = new Set(listed(deleted));
  return listed(files).filter((path) => !gone.has(path));
}

/** The last commit or, before the first one, an empty tree. */
const baseline = (cwd: string) => git(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD']).catch(() => git(cwd, ['hash-object', '-t', 'tree', '--stdin'], '')).then((id) => id.trim());

const COMPARE = ['--relative', '--no-renames', '--no-ext-diff', '--no-textconv'];

/** What is not in a commit yet. */
export async function listChanges(cwd: string): Promise<ChangedFile[]> {
  const base = await baseline(cwd);
  const [tracked, untracked] = await Promise.all([git(cwd, ['diff', '--name-status', '-z', ...COMPARE, base]), git(cwd, ['ls-files', '--others', '--exclude-standard', '-z'])]);
  const kinds: Record<string, ChangedFile['kind']> = { A: 'add', D: 'delete' };
  const files = new Map<string, ChangedFile['kind']>();
  const fields = listed(tracked);
  for (let index = 0; index + 1 < fields.length; index += 2) files.set(fields[index + 1]!, kinds[fields[index]![0]!] ?? 'update');
  // One that left the index and is still on the disk comes in both lists.
  for (const path of listed(untracked)) files.set(path, files.has(path) ? 'update' : 'add');
  return [...files].map(([path, kind]) => ({ path, kind, secret: isSecretFile(path) })).sort((a, b) => a.path.localeCompare(b.path));
}

export async function diffOf(cwd: string, files: string[]): Promise<string> {
  if (!files.length) return '';
  return git(cwd, ['diff', ...COMPARE, await baseline(cwd), '--', ...files]);
}
