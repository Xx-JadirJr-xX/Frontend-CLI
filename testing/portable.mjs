// The portable workstation, as a user runs it: installs a tool, opens it and leaves. The tool has to go on.
// Needs `npm run pack -- ia-desktop` and `npm run dist`. Run by hand: node testing/portable.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { fakeProfile } from './fake-clis.mjs';
import { cleanEnv, root } from './launch.mjs';

const release = join(root, 'release');
const portable = join(release, readdirSync(release).find((file) => file.endsWith('-portatil.exe')));
const description = readdirSync(join(release, 'tools')).filter((file) => /^ia-desktop-.*\.json$/.test(file)).sort().at(-1);
const item = JSON.parse(readFileSync(join(release, 'tools', description), 'utf8'));
const server = createServer((request, response) => {
  if (request.url === '/catalog.json') response.end(JSON.stringify({ v: 1, packages: [{ ...item, url: `http://127.0.0.1:${server.address().port}/pacote.zip` }] }));
  else createReadStream(join(release, 'tools', description.replace(/json$/, 'zip'))).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const profile = fakeProfile({});
const port = 9391;
const wrapper = spawn(portable, [`--workstation-root=${profile.root}`, `--catalog=http://127.0.0.1:${server.address().port}/catalog.json`, `--remote-debugging-port=${port}`], { env: { ...cleanEnv(profile.env), TEMP: process.env.TEMP, TMP: process.env.TEMP }, stdio: 'ignore' });

async function until(what, check, seconds = 60) {
  for (let left = seconds * 4; left > 0; left -= 1) {
    const value = await check();
    if (value) return value;
    await sleep(250);
  }
  throw new Error(`Tempo esgotado: ${what}`);
}
const presence = join(profile.root, 'running', 'ia-desktop.json');
const pathOf = (pid) => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).Path`], { encoding: 'utf8' }).trim();
let tool = null;
try {
  const browser = await until('a janela', () => chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null));
  const page = await until('a página', () => browser.contexts()[0]?.pages()[0]);
  page.setDefaultTimeout(60_000);
  await page.getByRole('button', { name: 'Baixar IA Desktop' }).click();
  const started = Date.now();
  await page.getByRole('button', { name: 'Abrir IA Desktop' }).click();
  await until('a ferramenta', () => existsSync(presence));
  tool = JSON.parse(readFileSync(presence, 'utf8')).pid;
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
  if (tool) execFileSync('taskkill', ['/PID', String(tool), '/T', '/F'], { stdio: 'ignore' });
  if (wrapper.exitCode === null) wrapper.kill();
}
process.exit();
