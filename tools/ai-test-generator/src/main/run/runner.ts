import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { childEnv } from '@platform/main/cli/env';
import { killTree } from '@platform/main/cli/kill';
import type { TestResult } from '@tool/shared/suite';
import { insideProject } from '../project/files';
import { endMarked, RUN_VARIABLE } from './processes';
import { readReport } from './reports';
import { COMMAND_VARIABLE, WRAPPER_ARGS } from './wrapper';

/** The end is what says how it went. */
const MAX_OUTPUT = 200_000;
const MAX_REPORT = 30_000_000;
/** Where Maven and Gradle leave their reports, which no option can move. */
const REPORT_FOLDERS = ['target/surefire-reports', 'target/failsafe-reports', 'build/test-results/test'];

const PLACES = /\{(arquivos|relatorio|pasta)\}/g;

const isWindows = process.platform === 'win32';

const quoted = (path: string) => {
  // Between these nothing means anything to the shell of Linux, and a name there may have `$` or quotes.
  if (!isWindows) return `'${path.replaceAll("'", "'\\''")}'`;
  if (/["%\r\n]/.test(path)) throw new Error(`O caminho "${path}" não pode ir em um comando.`);
  return `"${path}"`;
};

/** Whether a place of the command is inside quotes, where the ones that protect a name would be plain letters. */
function isInQuotes(command: string, at: number): boolean {
  let open = '';
  for (let index = 0; index < at; index += 1) {
    const char = command[index]!;
    if (char === '\\' && open !== "'") index += 1;
    // A comment goes to the end of its line.
    else if (char === '#' && !open && (index === 0 || /\s/.test(command[index - 1]!))) while (index < at && command[index] !== '\n') index += 1;
    else if (open ? char === open : /["'`]/.test(char)) open = open ? '' : char;
  }
  return open !== '';
}

/** The command that will really run. `folder` is where the reports go. */
export function fillCommand(command: string, files: string[], folder: string): string {
  const values: Record<string, () => string> = { arquivos: () => files.map(quoted).join(' '), relatorio: () => quoted(join(folder, 'relatorio')), pasta: () => quoted(folder) };
  // Without files, an option that takes them would be left with nothing.
  const ready = files.length ? command : command.replace(/\s*--runTestsByPath\s+\{arquivos\}/, '').replace(/\s*\{arquivos\}/g, '');
  return ready
    .replace(PLACES, (place, name: string, at: number) => {
      if (!isWindows && isInQuotes(ready, at)) throw new Error(`Tire as aspas em volta de ${place}. Elas já são postas em cada caminho.`);
      return values[name]!();
    })
    .trim();
}

export interface RunOptions {
  cwd: string;
  command: string;
  /** Where the command leaves its reports. Made here, and removed at the end. */
  folder: string;
  signal: AbortSignal;
  onOutput: (text: string) => void;
}

export interface RunOutcome {
  code: number | null;
  took: number;
  output: string;
  tests: TestResult[] | null;
}

/** Only made when the command runs, which the user may still refuse. */
export const reportFolder = () => join(tmpdir(), `ai-test-generator-${randomUUID()}`);

function start(cwd: string, command: string, folder: string, mark: string): ChildProcess {
  const { FORCE_COLOR: _, ...env } = childEnv();
  // CI keeps the runners that watch files from waiting for changes forever.
  Object.assign(env, { CI: '1', NO_COLOR: '1', PYTHONIOENCODING: 'utf-8', PLAYWRIGHT_JUNIT_OUTPUT_FILE: join(folder, 'relatorio'), ...(isWindows ? { [COMMAND_VARIABLE]: command } : { [RUN_VARIABLE]: mark }) });
  const shell = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const options = { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] as ['ignore', 'pipe', 'pipe'] };
  if (isWindows && existsSync(shell)) return spawn(shell, WRAPPER_ARGS, options);
  return spawn(command, { ...options, shell: true });
}

async function reportsIn(folder: string, since: number): Promise<TestResult[] | null> {
  const names = await readdir(folder, { recursive: true }).catch(() => []);
  const all: TestResult[][] = [];
  for (const name of names.slice(0, 2000)) {
    const file = join(folder, name);
    const about = await stat(file).catch(() => null);
    if (!about?.isFile() || about.size > MAX_REPORT || about.mtimeMs < since) continue;
    const tests = readReport(await readFile(file, 'utf8'));
    if (tests) all.push(tests);
  }
  return all.length ? all.flat() : null;
}

/** Runs the tests of a project and reads the reports they leave. Aborting ends everything that was started. */
export async function runTests({ cwd, command, folder, signal, onOutput }: RunOptions): Promise<RunOutcome> {
  const started = Date.now();
  let output = '';
  try {
    signal.throwIfAborted();
    await mkdir(folder, { recursive: true });
    // It may have been stopped while the folder was being made.
    signal.throwIfAborted();
    const code = await new Promise<number | null>((resolve, reject) => {
      const mark = randomUUID();
      const child = start(cwd, command, folder, mark);
      const endLoose = () => isWindows || endMarked(mark);
      const stop = () => {
        killTree(child);
        endLoose();
      };
      signal.addEventListener('abort', stop, { once: true });
      for (const stream of [child.stdout!, child.stderr!]) {
        stream.setEncoding('utf8').on('data', (chunk: string) => {
          const text = stripVTControlCharacters(chunk);
          output = (output + text).slice(-MAX_OUTPUT);
          onOutput(text);
        });
      }
      const finish = (exit: number | null) => {
        signal.removeEventListener('abort', stop);
        resolve(signal.aborted ? null : exit);
      };
      child.on('error', reject);
      child.on('close', finish);
      // Without a job, something left behind can keep the output open for as long as it lives.
      child.on('exit', endLoose);
      child.on('exit', (exit) => setTimeout(finish, 3000, exit).unref());
    });
    // File systems round the time, and the first report may be written at once.
    const since = started - 2000;
    let tests = signal.aborted ? null : await reportsIn(folder, since);
    if (!tests && !signal.aborted) {
      const found = await Promise.all(REPORT_FOLDERS.map((place) => insideProject(cwd, place).then((path) => reportsIn(path, since), () => null)));
      const some = found.filter((list) => list !== null);
      if (some.length) tests = some.flat();
    }
    return { code, took: Date.now() - started, output, tests };
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
  }
}
