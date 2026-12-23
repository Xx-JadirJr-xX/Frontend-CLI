// Closes the window like a user does and checks that neither the app nor a CLI keeps running.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import electronPath from 'electron';
import { fakeProfile, statusCli } from './fake-clis.mjs';
import { cleanEnv, root } from './launch.mjs';

const powershell = async (command) =>
  (await promisify(execFile)('powershell', ['-NoProfile', '-Command', command])).stdout.trim();

async function until(what, check) {
  const deadline = Date.now() + 20_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Tempo esgotado esperando ${what}.`);
    await sleep(200);
  }
}

const scenarios = {
  // Loading the model list starts `codex app-server`, which stays open while the app runs.
  'com o Codex em execução': { codex: readFileSync(new URL('./fake-codex.cjs', import.meta.url), 'utf8') },
  'sem nada em execução': { claude: statusCli({ version: '2.1.317', stdout: '{"loggedIn":false}', code: 1 }) },
};

async function run([name, clis]) {
  const { userData, env } = fakeProfile(clis);
  const profile = dirname(userData).split('\\').at(-1);
  const processes = async () =>
    Number(await powershell(`@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*${profile}*app-server*' }).Count`));

  const child = spawn(electronPath, [root, `--user-data-dir=${userData}`], { env: cleanEnv(env), stdio: 'ignore' });
  const exited = new Promise((resolve) => child.on('exit', () => resolve(true)));
  try {
    if (clis.codex) await until('o Codex iniciar', async () => (await processes()) === 1);
    // Has no effect until the window is on screen, so it is repeated until the app leaves.
    const close = () => powershell(`Get-Process -Id ${child.pid} -ErrorAction SilentlyContinue | ForEach-Object { $_.CloseMainWindow() }`);
    await until('a janela fechar', async () => (await close().catch(() => '')) === 'True' || child.exitCode !== null);
    assert.ok(await Promise.race([exited, sleep(8000, false)]), `${name}: o app não encerrou`);
    await until('o CLI encerrar', async () => (await processes()) === 0);
    console.log(`ok ${name}`);
  } finally {
    child.kill();
  }
}

await Promise.all(Object.entries(scenarios).map(run));
