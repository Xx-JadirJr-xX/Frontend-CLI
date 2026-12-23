// Opens the packaged app, which has only the files the installer brings, and uses the parts that
// depend on them: the interface, the Agent SDK, the database and the terminal.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';
import { fakeProfile, gitFolder } from './fake-clis.mjs';
import { cleanEnv, root } from './launch.mjs';

const folder = join(root, 'release', 'win-unpacked');
assert.ok(!existsSync(join(folder, 'resources', 'app.asar.unpacked', 'node_modules', '@anthropic-ai')), 'o CLI do Claude não pode ir junto');

const profile = fakeProfile({ claude: readFileSync(new URL('./fake-claude.cjs', import.meta.url), 'utf8') });
const app = await _electron.launch({
  executablePath: join(folder, 'Dev Workstation.exe'),
  args: ['--disable-gpu', `--user-data-dir=${profile.userData}`],
  env: cleanEnv({ ...profile.env, PATH: `${profile.env.PATH};${gitFolder()}` }),
});
const page = await app.firstWindow();
page.setDefaultTimeout(60_000);
try {
  assert.equal(await page.title(), 'Dev Workstation');
  const project = mkdtempSync(join(tmpdir(), 'loja-'));
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ filePaths: [path] });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, project);
  await page.getByRole('radio', { name: 'Claude' }).and(page.locator(':enabled')).waitFor();
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Tarefa').fill('Oi');
  await page.keyboard.press('Enter');
  await page.getByText('Claude ouviu: Oi').waitFor();
  console.log('ok conversa pelo Agent SDK');
  await page.getByRole('tab', { name: 'Terminal' }).click();
  await page.locator('.xterm-rows', { hasText: 'PS ' }).waitFor();
  await page.keyboard.type("Write-Output ('soma-' + (40 + 2))");
  await page.keyboard.press('Enter');
  await page.locator('.xterm-rows', { hasText: 'soma-42' }).waitFor();
  console.log('ok terminal');
} catch (error) {
  // The only trace of a failure on the build machine.
  console.log('foco em:', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200)).catch(() => '?'));
  console.log('terminal:', await page.locator('.xterm-rows').innerText({ timeout: 1000 }).catch(() => 'fechado'));
  throw error;
} finally {
  const child = app.process();
  await Promise.race([app.close().catch(() => {}), new Promise((done) => setTimeout(done, 5000))]);
  child.kill();
}
process.exit();
