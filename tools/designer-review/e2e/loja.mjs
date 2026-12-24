// The programs of Windows that the scripts review, made from the source code beside the prototype they follow.
import { execFileSync, spawn } from 'node:child_process';
import { basename, join } from 'node:path';
import { fixture, newFolder } from './helpers.mjs';

/** `name` tells apart the ones of scripts that run at the same time. */
export function makeLoja(name) {
  const exe = join(newFolder(), `${name}.exe`);
  const framework = join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  const libraries = ['PresentationFramework', 'PresentationCore', 'WindowsBase', 'System.Xaml', 'System.Windows.Forms', 'System.Drawing'].map((name) => `${name}.dll`).join();
  execFileSync(join(framework, 'csc.exe'), ['/nologo', '/target:winexe', `/lib:${join(framework, 'WPF')}`, `/r:${libraries}`, `/out:${exe}`, join(fixture('windows'), 'Loja.cs')], { stdio: ['ignore', 'pipe', 'pipe'] });
  return exe;
}
/** Opens it the way a user would have. */
export const openLoja = (exe, ...args) => spawn(exe, args, { stdio: 'ignore' });
/** Also the ones that the tool opened, which do not end with it. */
export const endLoja = (exe) => execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process ${basename(exe, '.exe')} -ErrorAction SilentlyContinue | Where-Object Path -eq '${exe}' | Stop-Process -Force`], { stdio: 'ignore' });
