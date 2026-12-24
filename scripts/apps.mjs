// The apps of this repository, and how to run commands in them.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const root = resolve(import.meta.dirname, '..');
export const bin = (name, path) => join(root, 'node_modules', name, path);

/** `workstation` and the name of each tool. */
export const APPS = ['workstation', ...readdirSync(join(root, 'tools')).filter((name) => existsSync(join(root, 'tools', name, 'package.json')))];
export const folderOf = (name) => (name === 'workstation' ? join(root, name) : join(root, 'tools', name));
export const manifestOf = (name) => JSON.parse(readFileSync(join(folderOf(name), 'package.json'), 'utf8'));

/** The apps named on the command line, or all of them. */
export function chosenApps() {
  const names = process.argv.slice(2).filter((name) => !name.startsWith('-'));
  const unknown = names.filter((name) => !APPS.includes(name) && name !== 'platform');
  if (unknown.length) {
    console.error(`Não existe: ${unknown.join(', ')}. Use: ${APPS.join(', ')}.`);
    process.exit(1);
  }
  return names.length ? names : APPS;
}

/** Many times what the slowest one takes. */
const PATIENCE = 8 * 60_000;
/** What was running when one of them got stuck, which is usually the reason. */
const stuck = () => (process.platform === 'win32' ? '' : execFileSync('ps', ['-eo', 'pid,ppid,stat,etimes,args', '--sort', 'start_time'], { encoding: 'utf8' }).split('\n').slice(-25).join('\n'));

/** Resolves to the exit code and what was printed. */
export const run = (args, options = {}) =>
  new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, args, { cwd: root, ...options });
    let output = '';
    child.stdout?.on('data', (chunk) => (output += chunk));
    child.stderr?.on('data', (chunk) => (output += chunk));
    const end = (code) => done({ code, output, seconds: (Date.now() - started) / 1000 });
    const timer = setTimeout(() => {
      output += `\nPassou de ${PATIENCE / 60_000} minutos e foi encerrado.\n${stuck()}`;
      child.kill('SIGKILL');
      end(1);
    }, PATIENCE);
    child.on('close', (code) => {
      clearTimeout(timer);
      end(code);
    });
  });

export const build = (name) => run([bin('electron-vite', 'bin/electron-vite.js'), 'build'], { cwd: folderOf(name) });

/** Runs a few at a time: each takes a whole processor. */
export async function pool(tasks, size = 4) {
  const results = [];
  const queue = [...tasks.entries()];
  await Promise.all(
    Array.from({ length: size }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) results[next[0]] = await next[1]();
    }),
  );
  return results;
}

/** Prints one line for each result and the whole output of those that failed. */
export function report(results) {
  for (const { name, code, seconds } of results) console.log(`${code === 0 ? 'ok   ' : 'FALHA'} ${name} (${seconds.toFixed(1)} s)`);
  for (const { name, code, output } of results) if (code !== 0) console.log(`\n--- ${name}\n${output.trim()}`);
  process.exitCode = results.some(({ code }) => code !== 0) ? 1 : 0;
}
