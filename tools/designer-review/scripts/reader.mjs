// Makes the program that looks at windows, out of `reader`, with the compiler that comes with Windows. Only when something changed.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../reader', import.meta.url));
const out = fileURLToPath(new URL('../out/reader', import.meta.url));
export const reader = join(out, 'window-reader.exe');

/** Several builds and tests may need it at the same time, so each makes its own and puts it in place at the end. */
export function makeReader() {
  if (process.platform !== 'win32') return;
  const files = readdirSync(source).sort();
  const hash = createHash('sha256');
  for (const file of files) hash.update(readFileSync(join(source, file)));
  const version = hash.digest('hex');
  const stamp = join(out, 'version.txt');
  if (existsSync(reader) && existsSync(stamp) && readFileSync(stamp, 'utf8') === version) return;

  const draft = join(out, `draft-${process.pid}`);
  mkdirSync(draft, { recursive: true });
  try {
    const run = (program, args) => execFileSync(program, args, { cwd: source, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(source, 'interop.ps1'), '-Out', join(draft, 'interop.dll')]);
    const compiler = join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    try {
      run(compiler, ['/nologo', '/target:exe', '/platform:x64', '/optimize+', '/warnaserror+', '/nowarn:1701,1702', `/link:${join(draft, 'interop.dll')}`, '/r:System.Drawing.dll,System.Web.Extensions.dll', `/out:${join(draft, 'window-reader.exe')}`, ...files.filter((file) => file.endsWith('.cs'))]);
    } catch (error) {
      throw new Error(`O leitor de janelas não compilou:\n${error.stdout || error.message}`, { cause: error });
    }
    renameSync(join(draft, 'window-reader.exe'), reader);
    writeFileSync(stamp, version);
  } finally {
    rmSync(draft, { recursive: true, force: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) makeReader();
