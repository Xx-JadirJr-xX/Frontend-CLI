// The Git screen on a real repository with a local server.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { addGit, fakeProfile } from '../../../testing/fake-clis.mjs';
import { clickUnder, launchApp, shots } from '../../../testing/launch.mjs';

const base = mkdtempSync(join(tmpdir(), 'loja-'));
const project = join(base, 'projeto');
const server = join(base, 'servidor.git');
const colleague = join(base, 'colega');
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Ana', '-c', 'user.email=a@a', ...args], { cwd, stdio: 'pipe' }).toString().trim();
const commit = (cwd, message, files) => {
  for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, name), text);
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', message);
};
git(base, 'init', '-q', '--bare', '-b', 'main', server);
git(base, 'init', '-q', '-b', 'main', project);
for (const [key, value] of [['user.name', 'Ana'], ['user.email', 'a@a'], ['core.autocrlf', 'false']]) git(project, 'config', key, value);
commit(project, 'Início do projeto', { 'frete.ts': 'export const frete = 1;\n' });
git(project, 'switch', '-qc', 'cupom');
commit(project, 'Adiciona cupom', { 'cupom.ts': 'export const cupom = 1;\n' });
git(project, 'switch', '-q', 'main');
commit(project, 'Ajusta frete', { 'frete.ts': 'export const frete = 2;\n' });
git(project, 'merge', '-q', '--no-edit', 'cupom');
git(project, 'remote', 'add', 'origin', server);
git(project, 'push', '-q', '-u', 'origin', 'main');
git(base, 'clone', '-q', server, colleague);
commit(colleague, 'Correção da colega', { 'colega.ts': 'export {};\n' });
git(colleague, 'push', '-q');

const profile = fakeProfile({ codex: readFileSync(new URL('../../../testing/fake-codex.cjs', import.meta.url), 'utf8') });
addGit(profile);
const { app, page, errors, close } = await launchApp('ia-desktop', profile);
page.setDefaultTimeout(60_000);
const button = (name) => page.getByRole('button', { name });
const idle = () => page.locator('.git-toolbar .working').waitFor({ state: 'detached' });

try {
  await page.getByRole('radio', { name: 'Codex' }).and(page.locator(':checked')).waitFor();
  // The icon goes to the folder that was just chosen, and not to the one before it.
  for (const folder of [colleague, project]) {
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ filePaths: [path] });
      dialog.showMessageBox = async () => ({ response: 0 });
    }, folder);
    await page.locator('.new-session .prompt-row button:has(svg)').nth(1).click();
    await page.locator('.new-session').getByRole('button', { name: basename(folder), exact: true }).waitFor();
    await page.getByRole('button', { name: 'Git do projeto', exact: true }).click({ timeout: 10_000 });
    await page.locator('.commit-subject').first().waitFor();
    assert.equal(await page.locator('.commit-subject', { hasText: 'Correção da colega' }).count(), folder === colleague ? 1 : 0);
    await page.getByRole('button', { name: 'Conversas', exact: true }).click();
  }
  console.log('ok o ícone do Git segue a pasta escolhida');

  await page.getByLabel('Tarefa').fill('Algo demorado');
  await page.keyboard.press('Enter');
  await page.locator('.session-status', { hasText: 'Trabalhando' }).waitFor();

  // While the agent works, looking is fine and changing is not.
  await clickUnder(page.locator('.project header'), button('Git de projeto'));
  await page.locator('.commit-subject', { hasText: 'Início do projeto' }).waitFor();
  assert.equal(await page.locator('.commits > li').count(), 4);
  await button('Fetch').click();
  await button('Pull 1').click();
  await page.getByText('O Codex está trabalhando nesta pasta').waitFor();
  await page.locator('.session-link:has(.status-dot)').click();
  await button('Parar').click();
  await page.locator('.session-status', { hasText: 'Concluída' }).waitFor();
  console.log('ok trava enquanto a IA trabalha');

  await button('Git de projeto').click();
  await button('Pull 1').click();
  await page.locator('.commit-subject', { hasText: 'Correção da colega' }).waitFor();
  console.log('ok fetch e pull');

  // Commits one of two files, and keeps the other for later.
  writeFileSync(join(project, 'frete.ts'), 'export const frete = 3;\n');
  writeFileSync(join(project, 'rascunho.ts'), 'export {};\n');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByLabel('Incluir rascunho.ts').uncheck();
  await page.getByLabel('Mensagem do commit').fill('Frete novo');
  await page.locator('.git-details').getByRole('button', { name: /^frete\.ts/ }).click();
  await page.locator('.review-line[data-line=add]').waitFor();
  await page.screenshot({ path: join(shots, 'git-commit.png') });
  await button('Fazer commit de 1 arquivo').click();
  await page.locator('.commit-subject', { hasText: 'Frete novo' }).waitFor();
  assert.equal(git(project, 'show', '--name-only', '--format=', 'HEAD'), 'frete.ts');
  await idle();
  await button('Push 1').click();
  await page.getByText('Commits enviados.').waitFor();
  assert.equal(git(server, 'log', '-1', '--format=%s', 'main'), 'Frete novo');
  console.log('ok commit parcial e push');

  await page.getByLabel('Mensagem do commit').fill('rascunho');
  await button('Guardar tudo para depois').click();
  await button('Restaurar').waitFor({ state: 'attached' });
  await page.getByText('Nenhuma alteração desde o último commit.').waitFor();
  await idle();
  await clickUnder(page.locator('.branches li', { hasText: 'rascunho' }), button('Restaurar'));
  await page.getByLabel('Incluir rascunho.ts').waitFor();
  console.log('ok guardar e restaurar');

  // A branch from an old commit, and going back.
  await page.locator('.commit', { hasText: 'Início do projeto' }).click();
  await button('Criar branch aqui').click();
  await page.getByLabel('Nome da branch').fill('teste antigo');
  await page.screenshot({ path: join(shots, 'git-history.png') });
  await button('Criar branch', { exact: true }).last().click();
  await page.locator('.branches li[data-current]', { hasText: 'teste-antigo' }).waitFor();
  await idle();
  commit(project, 'Só aqui', { 'so-aqui.ts': 'export {};\n' });
  await clickUnder(page.locator('.branches li', { hasText: 'main' }).first(), page.locator('.branches li', { hasText: 'main' }).first().getByRole('button', { name: 'Ir' }));
  await page.locator('.branches li[data-current]', { hasText: 'main' }).waitFor();
  await idle();

  // Its only commit exists nowhere else, so deleting asks first.
  await clickUnder(page.locator('.branches li', { hasText: 'teste-antigo' }), button('Apagar teste-antigo'));
  await page.getByRole('dialog').waitFor();
  await page.screenshot({ path: join(shots, 'git-delete.png') });
  await button('Cancelar').click();
  assert.notEqual(git(project, 'branch', '--list', 'teste-antigo'), '');
  await idle();
  await clickUnder(page.locator('.branches li', { hasText: 'teste-antigo' }), button('Apagar teste-antigo'));
  await button('Apagar mesmo assim').click();
  await page.locator('.branches li', { hasText: 'teste-antigo' }).waitFor({ state: 'detached' });
  console.log('ok branches');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: join(shots, 'git-dark.png') });
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'git-failure.png') });
  throw error;
} finally {
  await close();
}
