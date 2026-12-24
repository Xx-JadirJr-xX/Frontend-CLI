// Projects, past conversations and the side panel, on a real Git repository.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addGit, fakeProfile } from '../../../testing/fake-clis.mjs';
import { clickUnder, launchApp, shots } from '../../../testing/launch.mjs';

const project = mkdtempSync(join(tmpdir(), 'loja-'));
const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: project, stdio: 'pipe' });
git('init', '-q', '-b', 'main');
writeFileSync(join(project, 'frete.ts'), 'export function frete(peso: number) {\n  return peso * 2;\n}\n');
git('add', '-A');
git('commit', '-qm', 'início');
writeFileSync(join(project, 'frete.ts'), 'export function frete(peso: number) {\n  return peso * 3;\n}\n');

const profile = fakeProfile({ codex: readFileSync(new URL('../../../testing/fake-codex.cjs', import.meta.url), 'utf8') });
addGit(profile);
const { app, page, errors, close } = await launchApp('ia-desktop', profile);
page.setDefaultTimeout(60_000);

try {
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, project);
  await page.getByRole('radio', { name: 'Codex' }).and(page.locator(':checked')).waitFor();
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Tarefa').fill('Oi');
  await page.keyboard.press('Enter');
  await page.getByText('Você disse: Oi').waitFor();

  // The diff, and a comment on one of its lines, which moves while the comment is being written.
  await page.getByRole('button', { name: /frete\.ts/ }).click();
  await page.locator('.review .tok-keyword', { hasText: 'return' }).first().waitFor();
  await page.getByRole('button', { name: 'Comentar a linha 2' }).last().click();
  await page.getByLabel('Comentário').fill('use uma constante');
  const source = readFileSync(join(project, 'frete.ts'), 'utf8');
  writeFileSync(join(project, 'frete.ts'), `// nova linha\n${source}`);
  await page.getByRole('button', { name: 'Atualizar alterações' }).click();
  await page.getByText('A linha que você comentava mudou').waitFor();
  writeFileSync(join(project, 'frete.ts'), source);
  await page.getByRole('button', { name: 'Atualizar alterações' }).click();
  assert.equal(await page.getByLabel('Comentário').inputValue(), 'use uma constante');
  await page.getByLabel('Comentário').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.getByLabel('Mensagem', { exact: true }).inputValue(), 'Em frete.ts, linha 2 (`return peso * 3;`): use uma constante');
  await page.screenshot({ path: join(shots, 'panel-changes.png') });
  console.log('ok comentário no diff');

  // A change made outside the app shows up after the next action of the agent.
  writeFileSync(join(project, 'novo.ts'), 'export {};\n');
  await page.getByLabel('Mensagem', { exact: true }).press('Enter');
  await page.getByRole('button', { name: /novo\.ts/ }).waitFor();
  console.log('ok alterações atualizadas');

  const statusbar = page.getByLabel('Barra de status');
  await statusbar.getByRole('button', { name: 'main 2 alterações' }).waitFor();
  await page.screenshot({ path: join(shots, 'statusbar.png') });

  await page.getByRole('tab', { name: 'Arquivos' }).click();
  await page.locator('.tree').getByRole('button', { name: 'frete.ts' }).click();
  const editor = page.locator('.cm-content');
  await editor.filter({ hasText: 'peso * 3' }).waitFor();
  await editor.locator('.tok-keyword', { hasText: 'function' }).waitFor();
  const source2 = readFileSync(join(project, 'frete.ts'), 'utf8');
  await editor.click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('// editado aqui');
  await page.keyboard.press('Enter');
  await page.getByRole('img', { name: 'Não salvo' }).waitFor();
  await page.screenshot({ path: join(shots, 'editor.png') });
  await page.keyboard.press('Control+s');
  await page.getByRole('img', { name: 'Não salvo' }).waitFor({ state: 'detached' });
  assert.equal(readFileSync(join(project, 'frete.ts'), 'utf8'), `// editado aqui\n${source2}`);

  // Changed outside: followed when there is nothing to lose, asked about when there is.
  const outside = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  writeFileSync(join(project, 'frete.ts'), `// de fora\n${source2}`);
  await outside();
  await editor.filter({ hasText: 'de fora' }).waitFor();
  await editor.click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('minha ');
  writeFileSync(join(project, 'frete.ts'), source2);
  await page.keyboard.press('Control+s');
  await page.getByText('mudou no disco enquanto você o editava').waitFor();
  assert.equal(readFileSync(join(project, 'frete.ts'), 'utf8'), source2);
  await page.getByRole('button', { name: 'Usar a versão do disco' }).click();
  await page.getByRole('img', { name: 'Não salvo' }).waitFor({ state: 'detached' });
  assert.equal(await editor.filter({ hasText: 'minha' }).count(), 0);

  // Line endings changed by a formatter do not leave the file as a single line.
  writeFileSync(join(project, 'frete.ts'), source2.replaceAll('\n', '\r\n'));
  await outside();
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.cm-line').count(), 4);
  writeFileSync(join(project, 'frete.ts'), source2);
  await outside();
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.cm-line').count(), 4);

  // Closing one with changes asks first.
  await editor.click();
  await page.keyboard.type('x');
  await page.getByRole('button', { name: 'Fechar frete.ts' }).click();
  await page.getByRole('button', { name: 'Fechar sem salvar' }).click();
  await page.locator('.tree').getByRole('button', { name: 'frete.ts' }).waitFor();
  assert.equal(readFileSync(join(project, 'frete.ts'), 'utf8'), source2);
  console.log('ok editor');

  await page.keyboard.press('Control+p');
  await page.keyboard.type('fret:3');
  await page.getByRole('option', { name: 'frete.ts' }).waitFor();
  await page.keyboard.press('Enter');
  await page.locator('.cm-activeLine', { hasText: '}' }).waitFor();
  await page.keyboard.press('Control+Shift+F');
  await page.getByLabel('Buscar no projeto').fill('PESO *');
  await page.getByText('1 resultado em 1 arquivo').waitFor();
  await page.screenshot({ path: join(shots, 'text-search.png') });
  await page.getByRole('button', { name: 'Diferenciar maiúsculas' }).click();
  await page.getByText('Nada encontrado.').waitFor();
  await page.getByRole('button', { name: 'Diferenciar maiúsculas' }).click();
  await page.locator('.search-results button').click();
  await page.locator('.cm-activeLine', { hasText: 'return peso' }).waitFor();
  await page.getByRole('button', { name: 'Fechar frete.ts' }).click();
  console.log('ok abrir rápido e busca');

  const field = page.getByLabel('Mensagem', { exact: true });
  await field.fill('');
  await field.pressSequentially('Leia @fret');
  await page.getByRole('option', { name: 'frete.ts' }).waitFor();
  await page.screenshot({ path: join(shots, 'mention.png') });
  await page.keyboard.press('Enter');
  assert.equal(await field.inputValue(), 'Leia @frete.ts ');
  // Escape closes the list and leaves the text alone.
  await field.pressSequentially('e @nov');
  await page.getByRole('option', { name: 'novo.ts' }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.completions').count(), 0);
  assert.equal(await field.inputValue(), 'Leia @frete.ts e @nov');
  console.log('ok menções');

  await page.getByLabel('Mensagem', { exact: true }).fill('Mostre um bloco de código');
  await page.getByLabel('Mensagem', { exact: true }).press('Enter');
  await page.locator('.code-block .tok-string', { hasText: 'SP' }).waitFor();
  await page.screenshot({ path: join(shots, 'code-colours.png') });
  await page.getByRole('button', { name: 'Copiar código' }).click();
  await page.getByRole('button', { name: 'Copiado' }).waitFor();
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), 'const frete = calcular("SP"); // por região');
  console.log('ok código colorido');

  await page.getByRole('tab', { name: 'Terminal' }).click();
  await page.locator('.xterm').waitFor();
  await page.waitForTimeout(1500);
  await page.keyboard.type(process.platform === 'win32' ? "Write-Output ('soma-' + (40 + 2))" : 'echo soma-$((40 + 2))');
  await page.keyboard.press('Enter');
  const screen = page.locator('.xterm-rows');
  await screen.filter({ hasText: 'soma-42' }).waitFor();
  await page.screenshot({ path: join(shots, 'panel-terminal.png') });
  // Switching tabs keeps the terminal.
  await page.getByRole('tab', { name: 'Uso' }).click();
  await page.getByRole('cell', { name: /loja-/ }).waitFor();
  await page.screenshot({ path: join(shots, 'panel-usage.png') });
  await page.getByRole('tab', { name: 'Terminal' }).click();
  await screen.filter({ hasText: 'soma-42' }).waitFor();
  console.log('ok terminal e uso');

  // Names, order and archive of past conversations.
  const row = (name) => page.locator(`.project li:has(.session-name:text-is("${name}"))`);
  const act = async (name, action) => {
    await clickUnder(row(name), page.getByRole('button', { name: `Ações de ${name}`, exact: true }));
    await page.getByRole('menuitem', { name: action }).click();
  };
  await act('E', 'Renomear');
  await page.keyboard.type('Cupom de Natal');
  await page.keyboard.press('Enter');
  await row('Cupom de Natal').waitFor();
  await act('Cupom de Natal', 'Fixar no topo');
  await page.locator('.project li:has([data-past])').first().filter({ hasText: 'Cupom de Natal' }).waitFor();
  await act('B', 'Arquivar');
  await page.getByRole('button', { name: 'Arquivadas (1)' }).waitFor();
  await page.screenshot({ path: join(shots, 'organized.png') });
  await page.keyboard.press('Control+k');
  await page.keyboard.type('resposta anti');
  await page.getByRole('option').filter({ hasText: 'Cupom de Natal' }).waitFor();
  await page.screenshot({ path: join(shots, 'conversation-search.png') });
  await page.keyboard.press('Escape');
  console.log('ok conversas organizadas');

  // A conversation started in the terminal continues here.
  await page.getByRole('button', { name: 'Mostrar mais 1' }).click();
  await page.locator('[data-past]', { hasText: 'Conversa feita no terminal' }).click();
  await page.getByText('Resposta antiga.').waitFor();
  await page.getByLabel('Mensagem', { exact: true }).fill('Continue');
  await page.keyboard.press('Enter');
  await page.getByText('Você disse: Continue').waitFor();
  assert.equal(await page.locator('.session-link:has(.status-dot)', { hasText: 'Conversa feita' }).count(), 1);
  assert.equal(await page.locator('[data-past]', { hasText: 'Conversa feita no terminal' }).count(), 0);
  await page.screenshot({ path: join(shots, 'resumed.png') });
  console.log('ok retomada do histórico');
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'workspace-failure.png') });
  throw error;
} finally {
  await close();
}
