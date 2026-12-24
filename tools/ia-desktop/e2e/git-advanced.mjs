// Merge, conflicts settled by hand and by an agent, undo, and a server that moved on.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile, gitFolder } from '../../../testing/fake-clis.mjs';
import { clickUnder, launchApp, shots } from '../../../testing/launch.mjs';

const base = mkdtempSync(join(tmpdir(), 'loja-'));
const project = join(base, 'projeto');
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Ana', '-c', 'user.email=a@a', ...args], { cwd, stdio: 'pipe' }).toString().trim();
const commit = (cwd, message, name, text) => {
  writeFileSync(join(cwd, name), text);
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', message);
};
const rate = (value) => `export const pedagio = 5;\n\nexport function frete(peso: number) {\n  return peso * ${value};\n}\n`;
git(base, 'init', '-q', '--bare', '-b', 'main', 'servidor.git');
git(base, 'init', '-q', '-b', 'main', 'projeto');
for (const [key, value] of [['user.name', 'Ana'], ['user.email', 'a@a'], ['core.autocrlf', 'false']]) git(project, 'config', key, value);
commit(project, 'Início', 'frete.ts', rate(1));
git(project, 'switch', '-qc', 'promocao');
commit(project, 'Frete promocional', 'frete.ts', rate(2));
git(project, 'switch', '-q', 'main');
commit(project, 'Reajuste do frete', 'frete.ts', rate(3));
git(project, 'remote', 'add', 'origin', join(base, 'servidor.git'));
git(project, 'push', '-q', '-u', 'origin', 'main');
const before = git(project, 'rev-parse', 'HEAD');

const profile = fakeProfile({ codex: readFileSync(new URL('../../../testing/fake-codex.cjs', import.meta.url), 'utf8') });
profile.env.PATH += `;${gitFolder()}`;
const { app, page, errors, close } = await launchApp('ia-desktop', profile);
page.setDefaultTimeout(60_000);
const button = (name, options) => page.getByRole('button', { name, ...options });
const openGit = async () => {
  await clickUnder(page.locator('.project header').first(), button('Git de projeto'));
};
const mergePromo = async () => {
  await page.locator('.branch', { hasText: 'promocao' }).click();
  await button('Merge de promocao em main').click();
  await page.getByText('Falta resolver 1 arquivo.').waitFor();
  await button('Ver conflitos').click();
};

try {
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, project);
  await page.getByRole('radio', { name: 'Codex' }).and(page.locator(':checked')).waitFor();
  await button('Escolher pasta').click();
  await page.getByLabel('Tarefa').fill('Oi');
  await page.keyboard.press('Enter');
  await page.getByText('Você disse: Oi').waitFor();
  await openGit();

  // By hand. Coming back to the window must not lose the choice.
  await mergePromo();
  assert.ok(await button('Marcar como resolvido').isDisabled());
  await page.getByLabel('Branch integrada').check();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(1500);
  assert.ok(await page.getByLabel('Branch integrada').isChecked());
  await page.screenshot({ path: join(shots, 'git-conflict.png') });
  await button('Marcar como resolvido').click();
  await button('Continuar').click();
  await page.getByText('Operação concluída.').waitFor();
  assert.equal(readFileSync(join(project, 'frete.ts'), 'utf8'), rate(2));
  assert.equal(git(project, 'rev-list', '--merges', '--count', 'HEAD'), '1');
  console.log('ok merge com conflito');

  await page.getByText('Última operação: merge de promocao.').waitFor();
  await page.screenshot({ path: join(shots, 'git-undo.png') });
  await button('Desfazer').click();
  await page.getByText('Operação desfeita.').waitFor();
  assert.equal(git(project, 'rev-parse', 'HEAD'), before);
  console.log('ok desfazer');

  // With an agent, whose result the user confirms.
  await mergePromo();
  await button('Pedir ao Codex').click();
  await page.getByText('Mantive os dois lados.').waitFor();
  await page.locator('.session-status', { hasText: 'Concluída' }).waitFor();
  await openGit();
  await page.getByText('Não há mais marcas de conflito').waitFor();
  await button('Marcar como resolvido').click();
  await button('Continuar').waitFor();
  await button('Cancelar merge').click();
  await page.getByText('Tudo voltou ao que era').waitFor();
  assert.equal(git(project, 'rev-parse', 'HEAD'), before);
  assert.equal(git(project, 'status', '--porcelain'), '');
  console.log('ok conflito resolvido pela IA, e cancelar');

  // Both sides moved on.
  git(base, 'clone', '-q', 'servidor.git', 'colega');
  commit(join(base, 'colega'), 'Da colega', 'colega.ts', 'export {};\n');
  git(join(base, 'colega'), 'push', '-q');
  commit(project, 'Meu trabalho', 'meu.ts', 'export {};\n');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await button('Push 1').click();
  await page.getByText('O servidor tem commits que não estão na sua branch.').waitFor();
  await button('Fazer pull').click();
  await page.getByText('Como juntar?').waitFor();
  await page.screenshot({ path: join(shots, 'git-diverged.png') });
  await button('Rebase', { exact: true }).click();
  await page.locator('.commit-subject', { hasText: 'Da colega' }).waitFor();
  await button('Push 1').click();
  await page.getByText('Commits enviados.').waitFor();
  assert.equal(git(join(base, 'servidor.git'), 'log', '--format=%s', '-2', 'main'), 'Meu trabalho\nDa colega');
  console.log('ok servidor à frente');
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'git-advanced-failure.png') });
  throw error;
} finally {
  await close();
}
