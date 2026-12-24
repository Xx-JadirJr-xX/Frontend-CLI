// The portable workstation, as a user runs it: opened twice, installs a tool, opens it and leaves. The tool has to go on.
// Needs `npm run pack -- ia-desktop` and `npm run dist`. On GitHub it runs on every build. By hand: node testing/portable.mjs [file]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { fakeProfile } from './fake-clis.mjs';
import { cleanEnv, root } from './launch.mjs';

const release = join(root, 'release');
const { version } = JSON.parse(readFileSync(join(root, 'workstation', 'package.json'), 'utf8'));
const portable = process.argv[2] ?? join(release, `Dev-Workstation-${version}-portatil.exe`);
const description = readdirSync(join(release, 'tools')).filter((file) => /^ia-desktop-.*\.json$/.test(file)).sort().at(-1);
const item = JSON.parse(readFileSync(join(release, 'tools', description), 'utf8'));
const server = createServer((request, response) => {
  if (request.url === '/catalog.json') response.end(JSON.stringify({ v: 1, packages: [{ ...item, url: `http://127.0.0.1:${server.address().port}/pacote.zip` }] }));
  else createReadStream(join(release, 'tools', description.replace(/json$/, 'zip'))).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const profile = fakeProfile({});
const port = 9391;
const open = (...args) => spawn(portable, [`--workstation-root=${profile.root}`, `--catalog=http://127.0.0.1:${server.address().port}/catalog.json`, ...args], { env: { ...cleanEnv(profile.env), TEMP: process.env.TEMP, TMP: process.env.TEMP }, stdio: 'ignore' });
const asked = Date.now();
const wrapper = open(`--remote-debugging-port=${port}`);

async function until(what, check, seconds = 60) {
  for (let left = seconds * 4; left > 0; left -= 1) {
    const value = await check();
    if (value) return value;
    await sleep(250);
  }
  throw new Error(`Tempo esgotado: ${what}`);
}
const presence = join(profile.root, 'running', 'ia-desktop.json');
/** Empty while there is no window to be seen, even if the program is running. */
const titleOf = (pid) => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).MainWindowTitle`], { encoding: 'utf8' }).trim();
/** Whether the window is minimized, after minimizing it when asked to. */
const minimized = (pid, minimize = false) => execFileSync('powershell', ['-NoProfile', '-Command', `
  Add-Type -Namespace Win -Name Api -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int how); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'
  $window = (Get-Process -Id ${pid}).MainWindowHandle
  ${minimize ? '[void][Win.Api]::ShowWindow($window, 6)' : ''}
  [Win.Api]::IsIconic($window)`], { encoding: 'utf8' }).trim() === 'True';
const pathOf = (pid) => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).Path`], { encoding: 'utf8' }).trim();
/** One that has just ended by itself is no failure, and must not hide the real one. */
const end = (pid) => {
  try {
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
};
let tool = null;
let again = null;
try {
  const browser = await until('a janela', () => chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null), 120);
  const page = await until('a página', () => browser.contexts()[0]?.pages()[0]);
  page.setDefaultTimeout(60_000);
  console.log(`ok abre (${((Date.now() - asked) / 1000).toFixed(1)} s)`);

  // Clicking on it again brings up the one that is open, and takes nothing from under it.
  const { pid } = JSON.parse(readFileSync(join(profile.root, 'running', 'workstation.json'), 'utf8'));
  await until('a janela aparecer', () => titleOf(pid) === 'Dev Workstation', 10);
  const folder = dirname(pathOf(pid));
  const files = () => readdirSync(folder, { recursive: true }).length;
  const before = files();
  assert.equal(minimized(pid, true), true);
  again = open();
  await until('a segunda abertura terminar', () => {
    assert.equal(files(), before, 'a segunda abertura mexeu nos arquivos da primeira');
    return again.exitCode !== null;
  });
  assert.equal(again.exitCode, 0);
  await until('a janela que já existia voltar', () => !minimized(pid), 10);
  console.log('ok aberta de novo, não mexe na que já está aberta');

  await page.getByRole('button', { name: 'Baixar IA Desktop' }).click();
  const started = Date.now();
  await page.getByRole('button', { name: 'Abrir IA Desktop' }).click();
  await until('a ferramenta', () => existsSync(presence));
  tool = JSON.parse(readFileSync(presence, 'utf8')).pid;
  await until('a janela da ferramenta aparecer', () => titleOf(tool) === 'IA Desktop', 10);
  console.log(`ok abre a ferramenta (${((Date.now() - started) / 1000).toFixed(1)} s, com a cópia do motor)`);
  assert.ok(pathOf(tool).startsWith(join(profile.root, 'runtime')), pathOf(tool));
  await page.evaluate(() => window.close());
  await until('a workstation fechar', () => wrapper.exitCode !== null);
  await sleep(5000);
  assert.ok(pathOf(tool), 'a ferramenta continua aberta');
  const responding = execFileSync('powershell', ['-NoProfile', '-Command', `$p = Get-Process -Id ${tool}; $p.Responding; $p.MainWindowTitle`], { encoding: 'utf8' });
  assert.match(responding, /True\s+IA Desktop/);
  console.log('ok a ferramenta continua depois que a workstation fecha');
} finally {
  server.close();
  if (tool) end(tool);
  // With what they opened, which would go on without them.
  for (const child of [again, wrapper]) if (child?.exitCode === null) end(child.pid);
}
process.exit();
