// Makes the program that opens and drives the app of a pull request, out of `driver`, with the compiler that comes with Windows. Only when something changed.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../driver', import.meta.url));
const out = fileURLToPath(new URL('../out/driver', import.meta.url));
export const driver = join(out, 'app-driver.exe');

/** Several builds and tests may need it at the same time, so each makes its own and puts it in place at the end. */
export function makeDriver() {
  if (process.platform !== 'win32') return;
  const files = readdirSync(source).sort();
  const hash = createHash('sha256');
  for (const file of files) hash.update(readFileSync(join(source, file)));
  const version = hash.digest('hex');
  const stamp = join(out, 'version.txt');
  if (existsSync(driver) && existsSync(stamp) && readFileSync(stamp, 'utf8') === version) return;

  const draft = join(out, `draft-${process.pid}`);
  mkdirSync(draft, { recursive: true });
  try {
    const framework = join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319');
    const libraries = ['System.Drawing', 'System.Web.Extensions', 'UIAutomationClient', 'UIAutomationTypes', 'WindowsBase'].map((name) => `${name}.dll`).join();
    try {
      execFileSync(join(framework, 'csc.exe'), ['/nologo', '/codepage:65001', '/target:exe', '/platform:x64', '/optimize+', '/warnaserror+', '/nowarn:1701,1702', '/win32manifest:app.manifest', `/lib:${join(framework, 'WPF')}`, `/r:${libraries}`, `/out:${join(draft, 'app-driver.exe')}`, ...files.filter((file) => file.endsWith('.cs'))], { cwd: source, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      throw new Error(`O motorista não compilou:\n${error.stdout || error.message}`, { cause: error });
    }
    renameSync(join(draft, 'app-driver.exe'), driver);
    writeFileSync(stamp, version);
  } finally {
    rmSync(draft, { recursive: true, force: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) makeDriver();
