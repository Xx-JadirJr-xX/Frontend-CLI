// What the scripts ask about the processes of the computer, on Windows and on Linux.
import { execFile, execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { promisify } from 'node:util';

const isWindows = process.platform === 'win32';
const powershell = async (command) => (await promisify(execFile)('powershell', ['-NoProfile', '-Command', command])).stdout.trim();

/** How many processes of a program have `text` in their command line. `name` goes without `.exe`. */
export async function countProcesses(name, text) {
  if (isWindows) return Number(await powershell(`@(Get-CimInstance Win32_Process -Filter "Name='${name}.exe'" | Where-Object { $_.CommandLine -like '*${text}*' }).Count`));
  return readdirSync('/proc').filter((pid) => {
    if (!/^\d+$/.test(pid)) return false;
    try {
      const line = readFileSync(`/proc/${pid}/cmdline`, 'utf8');
      return basename(line.split('\0')[0]) === name && line.includes(text);
    } catch {
      // It has just ended.
      return false;
    }
  }).length;
}

/** Asks the window of a process to close, as the user does. false while it has none. */
export async function closeWindow(pid) {
  if (isWindows) return (await powershell(`Get-Process -Id ${pid} -ErrorAction SilentlyContinue | ForEach-Object { $_.CloseMainWindow() }`)) === 'True';
  const { stdout } = await promisify(execFile)('wmctrl', ['-lp']);
  const window = stdout.split('\n').map((line) => line.split(/\s+/)).find(([, , owner]) => Number(owner) === pid);
  if (window) await promisify(execFile)('wmctrl', ['-ic', window[0]]);
  return Boolean(window);
}

/** Ends a process with everything it started. One that has already ended is no failure. */
export function endTree(pid) {
  try {
    if (isWindows) return void execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    const children = readdirSync(`/proc/${pid}/task`).flatMap((thread) => readFileSync(`/proc/${pid}/task/${thread}/children`, 'utf8').split(' ').filter(Boolean));
    children.forEach(endTree);
    process.kill(Number(pid), 'SIGKILL');
  } catch {}
}
