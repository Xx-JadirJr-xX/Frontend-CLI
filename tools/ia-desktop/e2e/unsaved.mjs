// What the user wrote and did not send or save is never lost without a word.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const profile = fakeProfile({ codex: readFileSync(new URL('../../../testing/fake-codex.cjs', import.meta.url), 'utf8') });
const projects = ['um', 'dois'].map((name) => {
  const folder = mkdtempSync(join(tmpdir(), `loja-${name}-`));
  writeFileSync(join(folder, 'a.txt'), 'arquivo\n');
  writeFileSync(join(folder, 'AGENTS.md'), 'linha um\r\nlinha dois\r\n');
  return folder;
});
const field = (page) => page.locator('.session[data-focused]').getByLabel('Mensagem', { exact: true });
const conversation = (page, name) => page.locator('[data-past]', { hasText: new RegExp(`^${name}`) }).first();

const first = await launchApp('ia-desktop', profile);
try {
  const { app, page } = first;
  page.setDefaultTimeout(40_000);
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0 });
  });
  const editor = page.locator('.cm-content');
  await page.getByRole('radio', { name: 'Codex' }).and(page.locator(':checked')).waitFor();
  for (const [index, folder] of projects.entries()) {
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ filePaths: [path] });
    }, folder);
    if (index) await page.getByRole('button', { name: 'Nova conversa' }).click();
    await page.locator('.new-session .composer-row button:has(svg)').nth(1).click();
    await page.getByRole('button', { name: folder.split('\\').at(-1), exact: true }).first().waitFor();
    await page.getByLabel('Tarefa', { exact: true }).fill(`Tarefa ${index + 1}`);
    await page.keyboard.press('Enter');
    await page.getByText(`Você disse: Tarefa ${index + 1}`).waitFor();
    await page.getByRole('tab', { name: 'Arquivos' }).click();
    await page.locator('.tree').getByRole('button', { name: 'a.txt' }).click();
    await editor.filter({ hasText: 'arquivo' }).waitFor();
    // Opened by the user, so it takes the caret.
    assert.ok(await editor.evaluate((element) => element.contains(document.activeElement)), 'o editor recebe o foco ao abrir');
  }
  // Going to a conversation puts the caret in its message, not in the file next to it.
  for (const go of [() => page.locator('.session-link', { hasText: 'Tarefa 1' }).click(), () => page.keyboard.press('Control+Tab')]) {
    await go();
    await page.waitForTimeout(300);
    await page.keyboard.type('oi ');
    assert.equal(await page.getByRole('img', { name: 'Não salvo' }).count(), 0);
    assert.equal(await field(page).inputValue(), 'oi ');
  }
  // The search has a field of its own, which only takes the caret when the user goes there.
  const focused = (locator) => locator.evaluate((element) => element === document.activeElement);
  await page.getByRole('tab', { name: 'Buscar' }).click();
  assert.ok(await focused(page.getByLabel('Buscar no projeto')), 'a busca recebe o foco ao abrir');
  await page.waitForTimeout(600);
  for (let turn = 0; turn < 2; turn += 1) {
    await page.keyboard.press('Control+Tab');
    await page.waitForTimeout(300);
    assert.ok(await focused(field(page)), 'a busca não tira o foco da mensagem');
  }
  // Along the tabs with the arrows, the caret stays on them.
  await page.getByRole('tab', { name: 'Uso' }).click();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.locator('.xterm').waitFor();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'tab-search');
  await page.getByRole('tab', { name: 'Buscar' }).click();
  await page.getByRole('tab', { name: 'Terminal' }).click();
  await page.waitForFunction(() => document.activeElement?.closest('.xterm'));
  await page.getByRole('tab', { name: 'Arquivos' }).click();
  console.log('ok foco na mensagem e no painel');

  // Two sides, closing one from another screen.
  await page.locator('.project li', { hasText: 'Tarefa 1' }).hover();
  await page.getByRole('button', { name: 'Ações de Tarefa 1', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Abrir ao lado' }).click();
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.locator('.project li', { hasText: 'Tarefa 1' }).hover();
  await page.getByRole('button', { name: 'Fechar Tarefa 1' }).click();
  await page.locator('.session-link', { hasText: 'Tarefa 1' }).waitFor({ state: 'detached' });
  await page.getByRole('heading', { name: 'Configurações' }).waitFor();
  console.log('ok fechar um lado sem sair da tela');

  await conversation(page, 'C').click();
  await page.getByText('Resposta antiga.').waitFor();
  await field(page).fill('não terminei');
  await page.keyboard.press('Control+w');
  await page.locator('.session').waitFor({ state: 'detached' });
  await conversation(page, 'C').click();
  await page.getByText('Resposta antiga.').waitFor();
  assert.equal(await field(page).inputValue(), 'não terminei');
  console.log('ok mensagem espera a conversa voltar');

  // Instructions changed here and by someone else.
  const file = join(projects[0], 'AGENTS.md');
  await page.getByRole('button', { name: 'Extensões' }).click();
  await page.getByLabel('Projeto', { exact: true }).selectOption({ value: projects[0] });
  const open = page.locator('details', { hasText: 'Só neste projeto' }).filter({ hasText: 'Codex' });
  await open.locator('summary').click();
  const text = page.getByLabel('AGENTS.md do projeto');
  // Going back to what the file says does not close it under the user's hands.
  await text.fill('nada');
  await text.fill('linha um\nlinha dois\n');
  await page.waitForTimeout(200);
  assert.ok(await text.isVisible());
  await text.fill('minha\nlinha dois\n');
  await page.getByRole('button', { name: 'Nova conversa' }).click();
  await page.getByRole('button', { name: 'Extensões' }).click();
  await page.getByLabel('Projeto', { exact: true }).selectOption({ value: projects[0] });
  await text.waitFor();
  assert.equal(await text.inputValue(), 'minha\nlinha dois\n');
  // Closing the app asks.
  await app.evaluate(({ dialog, BrowserWindow }) => {
    dialog.showMessageBoxSync = (_window, { message }) => ((globalThis.asked = message), 1);
    BrowserWindow.getAllWindows()[0].close();
  });
  assert.match(await app.evaluate(() => globalThis.asked), /1 arquivo com alterações/);
  writeFileSync(file, 'do agente\r\n');
  // Saving another one does not make this forget where it started.
  const mine = page.locator('details', { hasText: 'Em todos os projetos' }).filter({ hasText: 'Codex' });
  await mine.locator('summary').click();
  await page.getByLabel('AGENTS.md pessoal').fill('pessoal');
  await mine.getByRole('button', { name: 'Criar arquivo' }).click();
  await mine.getByText('1 linha', { exact: true }).waitFor();
  await open.getByRole('button', { name: 'Salvar', exact: true }).click();
  await open.getByText('mudou no disco enquanto').waitFor();
  assert.equal(readFileSync(file, 'utf8'), 'do agente\r\n');
  await page.screenshot({ path: join(shots, 'instructions-conflict.png') });
  await open.getByRole('button', { name: 'Salvar a minha por cima' }).click();
  await open.getByRole('img', { name: 'Não salvo' }).waitFor({ state: 'detached' });
  assert.ok(await text.isVisible());
  // With the line endings the file had.
  assert.equal(readFileSync(file, 'utf8'), 'minha\r\nlinha dois\r\n');
  // A link that leads out of the project is refused, and the others are still there.
  symlinkSync(mkdtempSync(join(tmpdir(), 'loja-fora-')), join(projects[1], 'CLAUDE.md'), 'junction');
  await page.getByLabel('Projeto', { exact: true }).selectOption({ value: projects[1] });
  const refused = page.locator('details', { hasText: 'não pôde ser aberto' });
  await refused.locator('summary').click();
  await refused.getByText('é um link para fora da pasta do projeto').waitFor();
  assert.equal(await page.locator('details:has(textarea)').count(), 3);
  await page.screenshot({ path: join(shots, 'instructions-link.png') });
  assert.deepEqual(first.errors, []);
  console.log('ok instruções');
  await page.waitForTimeout(500);
} catch (error) {
  await first.page.screenshot({ path: join(shots, 'unsaved-failure.png') });
  throw error;
} finally {
  await first.close();
}

const second = await launchApp('ia-desktop', profile);
try {
  second.page.setDefaultTimeout(40_000);
  await conversation(second.page, 'C').click();
  await second.page.getByText('Resposta antiga.').waitFor();
  assert.equal(await field(second.page).inputValue(), 'não terminei');
  console.log('ok mensagem espera o app voltar');

  // Coming from version 0.1.0, which kept the last model and permission in the page.
  const ask = { model: null, effort: null, permission: 'ask' };
  const old = { model: 'modelo-a', effort: 'high', permission: 'edits' };
  await second.page.evaluate((settings) => localStorage.setItem('ia-desktop.last-choices', JSON.stringify({ provider: 'codex', cwd: null, isolate: false, settings })), { claude: ask, codex: old });
  await second.page.reload();
  await second.page.locator('.session-link:has(.status-dot)').click();
  assert.equal(await field(second.page).inputValue(), 'não terminei');
  assert.deepEqual(JSON.parse(readFileSync(join(profile.root, 'settings.json'), 'utf8')).defaults.codex, old);
  assert.deepEqual(second.errors, []);
  console.log('ok recarregar a tela e padrões da versão anterior');
} finally {
  await second.close();
}
