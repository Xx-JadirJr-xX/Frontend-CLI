// A whole review: from the two branches to the verdict, the reports and the list. The AI is not a real one, and no application is opened.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newFolder, open } from './helpers.mjs';

const repository = newFolder();
const git = (...args) => execFileSync('git', ['-c', 'user.name=Ana', '-c', 'user.email=ana@example.com', ...args], { cwd: repository, stdio: 'pipe' }).toString();
git('init', '-q', '-b', 'main');
writeFileSync(join(repository, 'total.js'), 'export const total = (a, b) => a + b;\n');
git('add', '.');
git('commit', '-qm', 'Começo');
git('switch', '-qc', 'troca');
writeFileSync(join(repository, 'total.js'), 'export const total = (a, b) => a - b;\n');
git('commit', '-qam', 'Troca o <b>total</b>');

/** Runs inside the fake CLI. */
const answer = (prompt) => {
  const json = (value) => `\`\`\`json\n${JSON.stringify(value)}\n\`\`\``;
  if (prompt.includes('Entenda este PR')) return json({ summary: 'Muda o cálculo do total.', impact: 'low', behaviors: [], screens: [], risks: [] });
  if (prompt.includes('Descubra os comandos')) return json({ folder: '.', install: '', build: 'node --version', test: 'exit 1', run: '', notes: 'Sem aplicativo.' });
  if (prompt.includes('só a lente “Lógica”')) return json({ findings: [{ severity: 'medium', title: 'O total subtrai', file: 'total.js', line: 1, scenario: '2 e 1 dão 1.', evidence: 'a - b', fix: 'Use +.' }], unreviewed: [] });
  if (prompt.includes('só a lente')) return json({ findings: [], unreviewed: [] });
  if (prompt.includes('Verifique estes achados')) return json({ results: [{ id: 'A01', verdict: 'confirmed', severity: 'high', reason: 'Conferido.', duplicate_of: '' }] });
  if (/Crie até 5 cenários/.test(prompt)) return json({ scenarios: [{ title: 'Soma dois valores', category: 'function', priority: 'high', kind: 'ui', before: '', steps: ['1. Abrir o app'], expected: '3', why: '' }] });
  return 'Não sei.';
};
const { app, page, errors, close, failed, profile, shot } = await open(answer);
try {
  await page.getByRole('heading', { name: 'Nenhuma revisão ainda' }).waitFor();
  await page.keyboard.press('Control+n');
  await page.getByRole('heading', { name: 'Nova revisão' }).waitFor();
  const begin = page.getByRole('button', { name: 'Revisar', exact: true }).and(page.locator(':enabled'));
  await begin.click();
  await page.getByText('Escreva o endereço da PR no GitHub').waitFor();
  await page.getByText('Dois branches do Git').click();
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ filePaths: [path] });
  }, repository);
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Branch com a mudança').fill('troca');
  await page.getByLabel('Máximo de cenários').fill('5');
  await shot('new');
  await begin.click();
  await page.getByText(/Abra o Revisor de PR pela Dev Workstation/).waitFor();
  mkdirSync(join(profile.root, 'agent'));
  for (const name of ['link.cmd', 'link']) writeFileSync(join(profile.root, 'agent', name), '');
  console.log('ok pede o que falta para começar');

  await begin.click();
  // Nothing runs before the user agrees, and what they correct is what runs.
  await page.getByRole('heading', { name: 'Estes comandos podem rodar?' }).waitFor();
  assert.equal(await page.getByLabel('Compilar').inputValue(), 'node --version');
  await page.getByLabel('Compilar').fill('echo corrigido');
  await shot('commands');
  await page.getByRole('button', { name: 'Permitir e continuar' }).click();
  const verdict = page.locator('.pull-verdict');
  await verdict.getByRole('heading', { name: 'Reprovar' }).waitFor();
  assert.match(await verdict.innerText(), /O total subtrai[\s\S]*Não há comando para abrir o app/);
  await shot('verdict');
  await page.getByRole('tab', { name: /^Código/ }).click();
  await page.locator('.rows summary').click();
  await page.getByText('2 e 1 dão 1.').waitFor();
  await page.getByRole('tab', { name: /^Cenários 0\/1/ }).click();
  await page.locator('.rows summary').click();
  await page.getByText('O app não foi executado nesta revisão.').waitFor();
  await shot('scenarios');
  await page.getByRole('tab', { name: 'Registro' }).click();
  await page.getByLabel('Arquivo').selectOption('build.log');
  await page.locator('.log', { hasText: 'corrigido' }).waitFor();
  assert.equal(git('status', '--short'), '');
  assert.deepEqual(readdirSync(join(profile.dataOf('pr-reviewer'), 'work')), []);
  console.log('ok revisão do começo ao veredito, sem tocar na pasta');

  await page.getByRole('tab', { name: 'Veredito' }).click();
  for (const [name, extension, expected] of [['HTML', 'html', /Troca o &#60;b&#62;total/], ['Markdown', 'md', /^# Reprovar/], ['JSON', 'json', /"verdict": "reject"/]]) {
    const file = join(profile.root, `relatorio.${extension}`);
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ filePath: path });
    }, file);
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByText(`relatorio.${extension}`).waitFor();
    assert.match(readFileSync(file, 'utf8'), expected);
  }
  console.log('ok relatórios');

  // Again, with the commands of the last time. Refusing them runs nothing.
  await page.getByRole('button', { name: 'Revisar de novo' }).click();
  await page.getByText('São os que você aprovou da última vez').waitFor();
  assert.equal(await page.getByLabel('Compilar').inputValue(), 'echo corrigido');
  await page.getByRole('button', { name: 'Não executar' }).click();
  await verdict.getByText(/não foi executado, por escolha sua|1 ponto não foi coberto|pontos não foram cobertos/).first().waitFor();
  assert.equal(await page.getByRole('heading', { name: 'Comandos' }).count(), 0);
  await page.keyboard.press('Alt+Home');
  assert.equal(await page.locator('.review-list > li').count(), 2);
  await shot('home');
  await app.evaluate(({ shell }) => {
    shell.trashItem = async (path) => void (globalThis.trashed = path);
  });
  await page.getByRole('button', { name: /^Mais ações/ }).first().click();
  await page.getByRole('menuitem', { name: 'Excluir' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const trashed = await app.evaluate(() => globalThis.trashed);
  assert.ok(existsSync(trashed) && trashed.startsWith(profile.dataOf('pr-reviewer')));
  await page.keyboard.press('Control+n');
  await page.getByRole('button', { name: /^Esquecer os comandos/ }).click();
  await page.getByRole('heading', { name: 'Comandos guardados' }).waitFor({ state: 'detached' });
  console.log('ok refaz, lista, exclui e esquece os comandos');
  assert.deepEqual(errors, []);
} catch (error) {
  await failed(error, 'review');
} finally {
  await close();
}
