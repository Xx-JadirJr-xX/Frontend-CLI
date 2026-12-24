// The real package of IA Desktop, installed as the workstation does it and opened by the same program. Needs `npm run pack -- ia-desktop`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createReadStream, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../testing/fake-clis.mjs';
import { cleanEnv, launchApp, root } from '../../testing/launch.mjs';

const isWindows = process.platform === 'win32';
const release = join(root, 'release', 'tools');
const description = readdirSync(release).filter((file) => /^ia-desktop-.*\.json$/.test(file)).sort().at(-1);
const item = JSON.parse(readFileSync(join(release, description), 'utf8'));
const server = createServer((request, response) => {
  if (request.url === '/catalog.json') response.end(JSON.stringify({ v: 1, packages: [{ ...item, url: `http://127.0.0.1:${server.address().port}/pacote.zip` }] }));
  else createReadStream(join(release, description.replace(/json$/, 'zip'))).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
/** Set by the build machine, to test the packaged workstation in place of the built one. */
const options = { executablePath: process.env.WORKSTATION_EXE };
const catalog = `--catalog=http://127.0.0.1:${server.address().port}/catalog.json`;
const profile = fakeProfile({ claude: readFileSync(new URL('../../testing/fake-claude.cjs', import.meta.url), 'utf8') });

const hub = await launchApp('workstation', profile, [catalog], options);
try {
  hub.page.setDefaultTimeout(60_000);
  assert.equal(await hub.page.title(), 'Dev Workstation');
  await hub.page.getByRole('button', { name: 'Baixar IA Desktop' }).click();
  await hub.page.getByRole('button', { name: 'Abrir IA Desktop' }).waitFor();
  // What the CLIs of the agents run, which is inside of the package.
  const [command, ...args] = isWindows ? ['cmd', '/d', '/c', join(profile.root, 'agent', 'link.cmd')] : [join(profile.root, 'agent', 'link')];
  const link = spawnSync(command, args, { input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n`, env: cleanEnv(profile.env), encoding: 'utf8', timeout: 30_000 });
  assert.match(link.stdout, /"name":"dev-workstation"/, link.stderr);
  console.log('ok a ligação dos agentes');
  console.log(`ok instala o IA Desktop ${item.version} (${Math.round(item.size / 1_000_000)} MB)`);
} finally {
  server.close();
  await hub.close();
}

const { app, page, errors, close } = await launchApp('workstation', profile, [catalog, '--tool=ia-desktop'], options);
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
