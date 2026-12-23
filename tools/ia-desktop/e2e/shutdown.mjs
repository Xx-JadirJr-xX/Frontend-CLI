// Closes the window like a user does and checks that neither the app nor a CLI keeps running.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import electronPath from 'electron';
import { fakeProfile, statusCli } from '../../../testing/fake-clis.mjs';
import { cleanEnv, root } from '../../../testing/launch.mjs';

const powershell = async (command) =>
  (await promisify(execFile)('powershell', ['-NoProfile', '-Command', command])).stdout.trim();

async function until(what, check) {
  const deadline = Date.now() + 90_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Tempo esgotado esperando ${what}.`);
    await sleep(200);
  }
}

const scenarios = {
  // Loading the model list starts `codex app-server`, which stays open while the app runs.
  'com o Codex em execução': { codex: readFileSync(new URL('../../../testing/fake-codex.cjs', import.meta.url), 'utf8') },
  // Closing while the app still waits for the version and the sign-in status.
  'com um CLI que não responde': { claude: 'setInterval(() => {}, 1000);' },
  'sem nada em execução': { claude: statusCli({ version: '2.1.317', stdout: '{"loggedIn":false}', code: 1 }) },
};

async function run([name, clis]) {
  const { root: data, env } = fakeProfile(clis);
  const profile = dirname(data).split('\\').at(-1);
  const processes = async () =>
    Number(await powershell(`@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*${profile}*' }).Count`));

  const child = spawn(electronPath, [join(root, 'tools', 'ia-desktop'), '--disable-gpu', `--workstation-root=${data}`], { env: cleanEnv(env), stdio: 'ignore' });
  let left = 0;
  const exited = new Promise((resolve) => child.on('exit', () => resolve((left = Date.now()))));
  try {
    if (clis.codex) await until('o Codex iniciar', async () => (await processes()) >= 1);
    // Has no effect until the window is on screen, so it is repeated until the app leaves.
    const close = () => powershell(`Get-Process -Id ${child.pid} -ErrorAction SilentlyContinue | ForEach-Object { $_.CloseMainWindow() }`);
    await until('a janela fechar', async () => {
      if ((await close().catch(() => '')) === 'True') return true;
      assert.equal(child.exitCode, null, `${name}: o app saiu antes de ser fechado`);
      return false;
    });
    // The app itself is done in milliseconds. On a busy machine Electron can take long to unload.
    const asked = Date.now();
    assert.ok(await Promise.race([exited, sleep(45_000, false)]), `${name}: o app não encerrou`);
    await until('o CLI encerrar', async () => (await processes()) === 0);
    console.log(`ok ${name} (saiu em ${((left - asked) / 1000).toFixed(1)} s)`);
  } finally {
    child.kill();
  }
}

// One at a time, so each measured exit is the app's own.
for (const [name, clis] of Object.entries(scenarios)) {
  await run([name, clis]).catch((error) => {
    console.error(`${name}: ${error.message}`);
    process.exitCode = 1;
  });
}
