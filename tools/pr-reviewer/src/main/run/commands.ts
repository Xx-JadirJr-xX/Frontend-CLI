import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { childEnv } from '@platform/main/cli/env';
import { endWithApp, GROUP, killTree } from '@platform/main/cli/kill';

const isWindows = process.platform === 'win32';

/** What the code of a pull request has no reason to know. */
const isSecret = (name: string) => /^(ANTHROPIC|CLAUDE|OPENAI|CODEX)|TOKEN|SECRET|PASSWORD|API_?KEY/i.test(name);
export const safeEnv = (source: NodeJS.ProcessEnv = process.env): Record<string, string> => Object.fromEntries(Object.entries(childEnv(source)).filter(([name]) => !isSecret(name)));

/**
 * Puts the whole path in place of a program of the project. `cmd.exe` does not take `bin/App.exe` with that
 * bar, and depending on how Windows is set up it does not look in the current folder either.
 */
export function wholePath(command: string, folder: string): string {
  const text = command.trim();
  const [, quoted, bare] = /^(?:"([^"]+)"|(\S+))/.exec(text) ?? [];
  const program = quoted ?? bare;
  if (!program || !isWindows) return text;
  const rest = text.slice(quoted === undefined ? program.length : program.length + 2);
  const full = resolve(folder, program);
  const found = ['', '.exe', '.cmd', '.bat'].map((end) => full + end).find((path) => extname(path) && existsSync(path) && statSync(path).isFile());
  return found ? `"${found}"${rest}` : text;
}

export interface Ended {
  /** null when it took too long. */
  code: number | null;
  seconds: number;
}

/** Runs a line that the user approved, with all it says in a file. Stopping it ends everything that it started. */
export async function runCommand(command: string, { cwd, log, limit, signal }: { cwd: string; log: string; limit: number; signal: AbortSignal }): Promise<Ended> {
  signal.throwIfAborted();
  const started = Date.now();
  const line = wholePath(command, cwd);
  // `cmd.exe` keeps the letters it began with, so another one is started after they change. The line gets
  // there in a variable that is only read after the quotes and the `&` were, and so arrives as it is.
  const child = isWindows
    ? spawn('cmd.exe', ['/d', '/v:on', '/s', '/c', '"chcp 65001>nul & cmd /d /s /c "!PR_REVIEWER_LINE!""'], { cwd, env: { ...safeEnv(), PR_REVIEWER_LINE: line }, windowsHide: true, windowsVerbatimArguments: true, stdio: ['ignore', 'pipe', 'pipe'] })
    : spawn('/bin/sh', ['-c', line], { ...GROUP, cwd, env: safeEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
  endWithApp(child);
  const file = createWriteStream(log);
  const { promise: failed, reject } = Promise.withResolvers<never>();
  failed.catch(() => {});
  file.on('error', reject);
  child.on('error', reject);
  for (const stream of [child.stdout, child.stderr]) stream.pipe(file, { end: false });
  // Both are waited for from the start: the second may come right after the first.
  const exited = new Promise<number | null>((done) => child.once('exit', done));
  const closed = new Promise((done) => child.once('close', done));
  let late = false;
  const stop = () => killTree(child);
  const timer = setTimeout(() => {
    late = true;
    stop();
  }, limit);
  signal.addEventListener('abort', stop, { once: true });
  try {
    // Something it left behind may keep its output open, so its own end is what counts.
    const code = await Promise.race([exited, failed]);
    await Promise.race([closed, new Promise((done) => setTimeout(done, 2000))]);
    signal.throwIfAborted();
    if (late) file.write(`\n[Revisor de PR] Encerrado: passou de ${Math.round(limit / 60_000)} min.\n`);
    return { code: late ? null : (code ?? 1), seconds: Math.round((Date.now() - started) / 100) / 10 };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    // What it left running, such as a server of the build, would keep the folder in use.
    if (!isWindows) stop();
    for (const stream of [child.stdout, child.stderr]) stream.unpipe(file);
    await new Promise<void>((done) => file.end(() => done()));
  }
}
