// Both agents on the same repository at once, then a review that goes from one to the other.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addGit, fakeProfile } from '../../../testing/fake-clis.mjs';
import { clickUnder, launchApp, shots } from '../../../testing/launch.mjs';

const project = mkdtempSync(join(tmpdir(), 'loja-'));
const git = (...args) => execFileSync('git', args, { cwd: project, stdio: 'pipe' }).toString().trim();
git('init', '-q', '-b', 'main');
git('config', 'user.name', 't');
git('config', 'user.email', 't@t');
writeFileSync(join(project, 'a.txt'), 'original\n');
git('add', '-A');
git('commit', '-qm', 'início');

const script = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const profile = fakeProfile({ claude: script('../../../testing/fake-claude.cjs'), codex: script('../../../testing/fake-codex.cjs') });
addGit(profile);
const { app, page, errors, close } = await launchApp('ia-desktop', profile);
page.setDefaultTimeout(60_000);

const start = async (provider, task) => {
  await page.getByRole('button', { name: 'Nova conversa' }).click();
  await page.locator('.provider-choice label', { hasText: provider }).click();
  await page.getByLabel('Tarefa').fill(task);
  await page.getByRole('button', { name: 'Iniciar', exact: true }).click();
};
const status = (text) => page.locator('.session-status', { hasText: text }).waitFor();
const allow = () => page.getByTestId('request').getByRole('button', { name: 'Permitir', exact: true }).click();

try {
  await app.evaluate(({ BrowserWindow, dialog, Notification }, folder) => {
    // Other tests open windows too, and the real focus moves between them.
    BrowserWindow.getAllWindows()[0].isFocused = () => true;
    dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    dialog.showMessageBox = async () => ({ response: 0 });
    globalThis.shown = [];
    // A machine without a desktop has nothing to show them.
    Notification.isSupported = () => true;
    Notification.prototype.show = function () {
      globalThis.shown.push(this.title);
    };
  }, project);
  await page.getByRole('radio', { name: 'Codex' }).and(page.locator(':enabled')).waitFor();
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Trabalhar em uma cópia').check();
  await page.screenshot({ path: join(shots, 'isolate.png') });

  // Claude waits for an answer in its copy while Codex works in another.
  await start('Claude', 'Escreva um arquivo');
  await status('Aguardando você');
  await start('Codex', 'Oi');
  await page.getByText('Você disse: Oi').waitFor();
  assert.equal(git('worktree', 'list').split('\n').length, 3);
  assert.equal(await page.locator('.project').count(), 1, 'as cópias pertencem ao mesmo projeto');
  await page.locator('.session-link', { hasText: 'Escreva um arquivo' }).click();
  await allow();
  await page.getByText('Escrevi claude.txt.').waitFor();
  assert.ok(!existsSync(join(project, 'claude.txt')), 'o projeto não pode mudar antes de integrar');
  console.log('ok duas IAs em paralelo');

  // Both on the screen. The panel and the shortcuts follow the one with the focus.
  await clickUnder(page.locator('.project li', { hasText: 'Oi' }).first(), page.getByRole('button', { name: 'Ações de Oi', exact: true }));
  await page.getByRole('menuitem', { name: 'Abrir ao lado' }).click();
  const sides = page.locator('.session');
  assert.equal(await sides.count(), 2);
  assert.equal(await page.locator('.session[data-focused] h1').innerText(), 'Oi');
  assert.equal(await page.locator('.panel').count(), 0);
  await page.screenshot({ path: join(shots, 'split.png') });
  await sides.nth(0).getByLabel('Mensagem', { exact: true }).click();
  assert.equal(await page.locator('.session[data-focused] h1').innerText(), 'Escreva um arquivo');
  await page.keyboard.press('Control+Alt+s');
  assert.ok(await page.evaluate(() => document.querySelector('.session[data-focused]').contains(document.activeElement)), 'o teclado segue o destaque');
  assert.equal(await page.locator('.session[data-focused] h1').innerText(), 'Oi');
  // Leaving and coming back by the left one keeps the choice.
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.locator('.project li', { hasText: 'Escreva um arquivo' }).first().locator('.session-link').click();
  assert.equal(await sides.count(), 2);
  await page.waitForTimeout(200);
  assert.equal(await page.locator('.session[data-focused] h1').innerText(), 'Escreva um arquivo');
  await page.getByRole('button', { name: 'Tirar Oi da tela' }).click();
  assert.equal(await sides.count(), 1);
  assert.equal(await page.locator('.panel').count(), 1);
  assert.equal(await page.locator('.session h1').innerText(), 'Escreva um arquivo');
  console.log('ok tela dividida');

  // Codex reviews, and the result returns to Claude.
  await page.getByRole('button', { name: 'Pedir revisão ao Codex' }).click();
  await page.getByText('Revisão de “Escreva um arquivo”.').waitFor();
  await page.screenshot({ path: join(shots, 'review.png') });
  await page.getByRole('button', { name: 'Levar para o Claude' }).click();
  assert.match(await page.getByLabel('Mensagem', { exact: true }).inputValue(), /^O Codex revisou o seu trabalho:/);
  await page.getByLabel('Mensagem', { exact: true }).press('Enter');
  await page.getByText('Claude ouviu: O Codex revisou').waitFor();
  console.log('ok revisão cruzada');

  await page.getByLabel('Mensagem do commit').fill('Arquivo do Claude');
  await page.screenshot({ path: join(shots, 'commit.png') });
  await page.getByRole('button', { name: 'Fazer commit' }).click();
  await page.getByRole('button', { name: 'Integrar 1 commit em main' }).click();
  await page.getByText('Integrado em main.').waitFor();
  assert.equal(readFileSync(join(project, 'claude.txt'), 'utf8').trim(), 'feito pelo Claude');
  console.log('ok commit e integração');

  // The copy is still used by the review, so it can only go afterwards.
  const remove = async () => {
    await page.getByRole('button', { name: 'Remover cópia…' }).click();
    await page.getByRole('button', { name: 'Remover cópia', exact: true }).click();
  };
  await remove();
  await page.getByText(/usa a mesma cópia/).waitFor();
  // Work that exists only in the editor holds the removal back.
  await page.keyboard.press('Control+p');
  await page.keyboard.type('a.txt');
  await page.getByRole('option', { name: 'a.txt' }).first().waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.cm-content').click();
  await page.keyboard.type('x');
  await page.getByRole('img', { name: 'Não salvo' }).waitFor();
  await page.getByRole('tab', { name: 'Alterações' }).click();
  await remove();
  await page.getByText(/Há arquivos não salvos nesta cópia: a.txt/).waitFor();
  await page.getByRole('tab', { name: 'Arquivos' }).click();
  await page.getByRole('button', { name: 'Fechar a.txt' }).click();
  await page.getByRole('button', { name: 'Fechar sem salvar' }).click();
  await page.getByRole('tab', { name: 'Alterações' }).click();

  await clickUnder(page.locator('.project li', { hasText: 'Revisão' }), page.getByRole('button', { name: /^Fechar Revisão/ }));
  await remove();
  await page.locator('.new-session').waitFor();
  assert.equal(git('worktree', 'list').split('\n').length, 2);
  console.log('ok remoção da cópia');

  // Away from the window, the user hears about it.
  await app.evaluate(({ BrowserWindow }) => (BrowserWindow.getAllWindows()[0].isFocused = () => false));
  await start('Claude', 'Escreva outro');
  await status('Aguardando você');
  await allow();
  await page.getByText('Escrevi claude.txt.').waitFor();
  assert.deepEqual(await app.evaluate(() => globalThis.shown), ['Claude precisa de você', 'Claude terminou']);
  console.log('ok notificações');
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'parallel-failure.png') });
  throw error;
} finally {
  await close();
}
