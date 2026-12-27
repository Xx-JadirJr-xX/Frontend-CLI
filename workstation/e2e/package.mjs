// The program that users get: every tool opens from it, and IA Desktop works with the native parts it brought. Needs `npm run pack`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../testing/fake-clis.mjs';
import { cleanEnv } from '../../testing/launch.mjs';
import { launchPackaged } from '../../testing/packaged.mjs';

const isWindows = process.platform === 'win32';
const profile = fakeProfile({ claude: readFileSync(new URL('../../testing/fake-claude.cjs', import.meta.url), 'utf8') });
const TITLES = { 'designer-review': 'Designer Review', 'pr-reviewer': 'Revisor de PR', video: 'Vídeo', image: 'Imagem', 'ai-compare': 'AI Compare', 'ai-test-generator': 'AI Test Generator', 'svg-icons': 'SVG e ícones' };

const hub = await launchPackaged(profile);
try {
  hub.page.setDefaultTimeout(60_000);
  assert.equal(await hub.page.title(), 'Dev Workstation');
  // One of them from the button, as the user does. The others below, where their windows can be seen from here.
  await hub.page.getByRole('button', { name: 'Abrir Imagem' }).click();
  await hub.page.locator('.catalog li', { hasText: 'Imagem' }).getByText('Mostrar').waitFor();
  process.kill(JSON.parse(readFileSync(join(profile.root, 'running', 'image.json'), 'utf8')).pid);
  await hub.page.locator('.catalog li', { hasText: 'Imagem' }).getByText('Abrir', { exact: true }).waitFor();
  // What the CLIs of the agents run, which is inside of the package.
  const [command, ...args] = isWindows ? ['cmd', '/d', '/c', join(profile.root, 'agent', 'link.cmd')] : [join(profile.root, 'agent', 'link')];
  const link = spawnSync(command, args, { input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n`, env: cleanEnv(profile.env), encoding: 'utf8', timeout: 30_000 });
  assert.match(link.stdout, /"name":"dev-workstation".*## Designer Review/, link.stderr);
  console.log('ok a central abre uma ferramenta, e a ligação dos agentes as encontra');
} finally {
  await hub.close();
}

for (const [id, title] of Object.entries(TITLES)) {
  const tool = await launchPackaged(profile, id);
  try {
    await tool.page.locator('.app').first().waitFor({ timeout: 60_000 });
    assert.equal(await tool.page.title(), title);
    assert.deepEqual(tool.errors, []);
  } finally {
    await tool.close();
  }
}
console.log('ok as outras sete abrem');

const { app, page, errors, close } = await launchPackaged(profile, 'ia-desktop');
try {
  page.setDefaultTimeout(60_000);
  assert.equal(await page.title(), 'IA Desktop');
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ filePaths: [path] });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, mkdtempSync(join(tmpdir(), 'loja-')));
  await page.getByRole('radio', { name: 'Claude' }).and(page.locator(':enabled')).waitFor();
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Tarefa', { exact: true }).fill('Oi');
  await page.keyboard.press('Enter');
  await page.getByText('Claude ouviu: Oi').waitFor();
  console.log('ok conversa pelo Agent SDK');
  await page.getByRole('tab', { name: 'Terminal' }).click();
  await page.locator('.xterm-rows', { hasText: isWindows ? 'PS ' : /[$#] / }).waitFor();
  await page.keyboard.type(isWindows ? "Write-Output ('soma-' + (40 + 2))" : 'echo soma-$((40 + 2))');
  await page.keyboard.press('Enter');
  await page.locator('.xterm-rows', { hasText: 'soma-42' }).waitFor();
  console.log('ok terminal');
  assert.deepEqual(errors, []);
} catch (error) {
  // The only trace of a failure on the build machine.
  console.log('foco em:', await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200)).catch(() => '?'));
  console.log('terminal:', await page.locator('.xterm-rows').innerText({ timeout: 1000 }).catch(() => 'fechado'));
  throw error;
} finally {
  await close();
}
