// From the target to a test that was written and run, in a sample project, with a scripted Codex.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile, gitFolder } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const cwd = mkdtempSync(join(tmpdir(), 'loja de exemplo '));
const put = (path, content) => writeFileSync(join(cwd, path), content);
const read = (path) => readFileSync(join(cwd, path), 'utf8');
for (const folder of ['src', 'tests']) mkdirSync(join(cwd, folder));
put('package.json', JSON.stringify({ type: 'module', scripts: { test: 'node --test' } }));
put('src/frete.js', "export function calcularFrete(compras, estado) {\n  if (compras < 0) throw new RangeError('Valor inválido');\n  if (compras >= 100) return 0;\n  return estado === 'SP' ? 10 : 25;\n}\n");
put('src/cupom.js', 'export const desconto = () => 0;\n');
put('tests/cupom.test.js', "import { test } from 'node:test';\ntest('cupom', () => {});\n");

const profile = fakeProfile({ codex: readFileSync(new URL('fake-codex.cjs', import.meta.url), 'utf8') });
profile.env.PATH += `;${gitFolder()}`;
const home = profile.env.USERPROFILE;
const answers = (...list) => writeFileSync(join(home, 'respostas.json'), JSON.stringify(list));
const asked = (count) => readFileSync(join(home, `pedido-${count}.txt`), 'utf8');
answers();

let { app, page, errors, close } = await launchApp('ai-test-generator', profile);
page.setDefaultTimeout(15_000);
const reply = (response, checkboxChecked = false) => app.evaluate(({ dialog }, value) => {
  dialog.showMessageBox = async (_, options) => ((globalThis.question = options), value);
}, { response, checkboxChecked });
const question = () => app.evaluate(() => globalThis.question);
const button = (name) => page.getByRole('button', { name, exact: true });
const row = (code) => page.locator('tbody tr', { has: page.getByText(code, { exact: true }) });
const report = page.getByTestId('report');
const cenario = (titulo, more = {}) => ({ titulo, tipo: 'happy', prioridade: 'high', preparacao: ['Loja aberta'], passos: ['Comprar', 'Fechar o pedido'], esperado: 'O frete é 0', origem: [{ arquivo: 'src/frete.js', linha: 3, trecho: 'if (compras >= 100) return 0;' }], ...more });

try {
  await page.getByRole('heading', { name: 'O que você quer testar?' }).waitFor();
  await app.evaluate(({ dialog }, folder) => (dialog.showOpenDialog = async () => ({ filePaths: [folder] })), cwd);
  await reply(0);
  await page.locator('main').getByRole('button', { name: 'Escolher a pasta do projeto' }).click();

  // The target.
  await page.getByLabel('Arquivos do projeto').fill('frete');
  await page.getByRole('checkbox', { name: 'src/frete.js' }).check();
  // In a small window the end of the form is reached by scrolling.
  assert.equal(await page.locator('main').evaluate((main) => getComputedStyle(main).overflowY), 'auto');
  await page.getByLabel(/^IA/).selectOption('codex');
  await page.getByLabel('Modelo').selectOption('modelo-a');
  await page.screenshot({ path: join(shots, 'generator-target.png') });
  answers({ cenarios: [cenario('Frete grátis a partir de 100'), cenario('Recusa valor negativo', { tipo: 'error', origem: [{ arquivo: 'src/sumiu.js', linha: 9 }] })] });
  await button('Gerar cenários').click();
  await row('CT-2').waitFor();
  assert.match(asked(1), /^readOnly[\s\S]*3\|   if \(compras >= 100\) return 0;/);
  assert.match(await row('CT-2').innerText(), /Este arquivo não existe no projeto/);
  assert.doesNotMatch(await row('CT-1').innerText(), /não existe/);
  console.log('ok gera e marca o que aponta para o nada');

  // More of them, and an answer that is of no use.
  answers('Não entendi.', 'Continuo sem entender.');
  await page.getByLabel('Pedir mais').fill('mais casos de erro');
  await button('Gerar').click();
  await report.getByText('fora do formato').waitFor();
  await report.getByText('Ver o que a IA respondeu').click();
  await report.getByText('Continuo sem entender.').waitFor();
  assert.equal(await page.locator('tbody tr').count(), 2);
  assert.equal(await page.getByLabel('Pedir mais').inputValue(), 'mais casos de erro');
  answers({ cenarios: [cenario('frete grátis, a partir de 100'), cenario('Cobra 25 fora de SP', { tipo: 'edge' })] });
  await button('Gerar').click();
  await report.getByText('1 cenário novo. 1 repetido ficou de fora.').waitFor();
  assert.match(asked(4), /mais casos de erro[\s\S]*CT-2: Recusa valor negativo/);
  assert.equal(await page.locator('tbody tr').count(), 3);
  console.log('ok uma resposta ruim não perde nada, e pedir mais soma');

  // What is being asked stays when looking at another tab.
  await page.getByLabel('Pedir mais').fill('ainda escrevendo');
  await page.getByRole('tab', { name: /Testes/ }).click();
  await page.getByRole('tab', { name: /Cenários/ }).click();
  assert.equal(await page.getByLabel('Pedir mais').inputValue(), 'ainda escrevendo');

  // Stopping.
  await button('Gerar').click();
  await page.getByTestId('job').getByRole('button', { name: 'Parar' }).click();
  await report.getByText('Interrompido.').waitFor();
  assert.equal(await page.locator('tbody tr').count(), 3);

  // Reviewing with the keyboard and the mouse.
  await row('CT-1').click();
  const form = page.getByRole('region', { name: 'Cenário CT-1' });
  await form.getByLabel('Título').fill('Frete grátis com 100, "exato"; sem centavos');
  await form.getByLabel('Passos').fill('Comprar, pagar\nFechar "o" pedido');
  await form.getByText('Salvo', { exact: true }).waitFor();
  await form.getByRole('button', { name: 'src/frete.js:3' }).click();
  await form.locator('[data-current]', { hasText: 'compras >= 100' }).waitFor();
  await page.screenshot({ path: join(shots, 'generator-review.png') });
  // Without a title it cannot be saved, and what was written is not lost.
  await form.getByLabel('Título').fill('');
  await form.getByText('O cenário precisa de um título.').waitFor();
  await form.getByRole('button', { name: 'Fechar cenário' }).click();
  await row('CT-1').click();
  assert.equal(await form.getByLabel('Título').inputValue(), '');
  await form.getByLabel('Título').fill('Frete grátis com 100, "exato"; sem centavos');
  await form.getByText('Salvo', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.matches('tr[data-scenario]'));
  await page.keyboard.press('a');
  await page.locator('tr[data-review="accepted"]', { hasText: 'CT-1' }).waitFor();
  await page.keyboard.press('Alt+ArrowDown');
  await page.waitForFunction(() => [...document.querySelectorAll('tbody tr')].map((line) => line.cells[0].innerText).join() === 'CT-2,CT-1,CT-3');
  await button('Recusar CT-2').click();
  await page.locator('tr[data-review="rejected"]', { hasText: 'CT-2' }).waitFor();
  await page.getByRole('button', { name: 'Aceitar os que faltam (1)' }).click();
  await page.locator('tr[data-review="accepted"]', { hasText: 'CT-3' }).waitFor();
  console.log('ok revisão');

  // Exporting.
  const saved = join(home, 'cenários.csv');
  await app.evaluate(({ dialog }, filePath) => (dialog.showSaveDialog = async () => ({ filePath })), saved);
  await page.keyboard.press('Control+e');
  const exporting = page.getByRole('dialog', { name: 'Exportar os cenários' });
  await exporting.getByRole('radio', { name: /CSV/ }).check();
  await page.screenshot({ path: join(shots, 'generator-export.png') });
  await exporting.getByRole('button', { name: 'Salvar arquivo' }).click();
  await page.getByText('Salvo em cenários.csv.').waitFor();
  const csv = readFileSync(saved, 'utf8');
  assert.ok(csv.includes('"Frete grátis com 100, ""exato""; sem centavos"') && csv.includes('"1. Comprar, pagar\n2. Fechar ""o"" pedido"'));
  assert.ok(!csv.includes('CT-2'));
  await button('Fechar aviso').click();
  console.log('ok exporta só os aceitos');

  // Automating: nothing is written before the user says so.
  const content = "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { calcularFrete } from '../src/frete.js';\n\ntest('CT-1 frete grátis', () => assert.equal(calcularFrete(100, 'SP'), 0));\ntest('CT-3 fora de SP', () => assert.equal(calcularFrete(50, 'RJ'), 99));\n";
  await page.getByRole('tab', { name: /Testes/ }).click();
  answers({ arquivos: [{ caminho: 'tests/frete.test.js', conteudo: content }, { caminho: 'src/frete.js', conteudo: '// troca' }, { caminho: 'tests/cupom.test.js', conteudo: "import { test } from 'node:test';\ntest('cupom', () => {});\n// CT-3\n" }], observacoes: 'Usei o node:test.' });
  await button('Escrever os testes de 2 cenários').click();
  const proposal = page.getByRole('region', { name: 'Testes para conferir' });
  await proposal.waitFor();
  assert.match(await proposal.innerText(), /Usei o node:test\.[\s\S]*não é um teste/);
  assert.equal(existsSync(join(cwd, 'tests/frete.test.js')), false);
  await page.screenshot({ path: join(shots, 'generator-proposal.png') });
  // The user corrects the second test, and leaves out the change to the other file.
  await button('Editar tests/frete.test.js').click();
  await page.getByLabel('Conteúdo de tests/frete.test.js').fill(content.replace('99', '25'));
  assert.equal(await proposal.getByRole('button', { name: /^Gravar/ }).isDisabled(), true);
  await button('Concluir').click();
  await proposal.getByRole('checkbox', { name: 'tests/cupom.test.js' }).uncheck();
  // Someone else made the same file in the meantime.
  put('tests/frete.test.js', '// do usuário\n');
  await proposal.getByRole('button', { name: 'Gravar 1 arquivo' }).click();
  await page.getByText('mudou no disco').waitFor();
  assert.equal(read('tests/frete.test.js'), '// do usuário\n');
  await button('Fechar aviso').click();
  await button('Comparar de novo').click();
  await proposal.locator('[data-line="del"]', { hasText: 'do usuário' }).waitFor();
  await proposal.getByRole('button', { name: 'Gravar 1 arquivo' }).click();
  await page.getByText('Gravado: tests/frete.test.js').waitFor();
  assert.equal(read('tests/frete.test.js'), content.replace('99', '25'));
  assert.doesNotMatch(read('tests/cupom.test.js'), /CT-3/);
  assert.match(read('src/frete.js'), /calcularFrete/);
  await button('Descartar').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Descartar' }).click();
  await proposal.waitFor({ state: 'detached' });
  console.log('ok confere, edita e grava sem passar por cima');

  // Running.
  await page.getByRole('tab', { name: /Execuções/ }).click();
  await reply(1);
  await button('Rodar os testes').click();
  await page.waitForTimeout(500);
  assert.match((await question()).detail, /^node --test .*"tests\/frete\.test\.js"\n\nEm: .*loja de exemplo/);
  assert.equal(await page.getByRole('region', { name: 'Resultado' }).count(), 0);
  await reply(0, true);
  await button('Rodar os testes').click();
  const result = page.getByRole('region', { name: 'Resultado' });
  await result.getByRole('heading', { name: '2 passaram' }).waitFor();
  put('src/frete.js', read('src/frete.js').replace('25', '30'));
  // The same command is not asked about again.
  await reply(1);
  await button('Rodar os testes').click();
  await result.getByRole('heading', { name: '1 falhou, 1 passou' }).waitFor();
  await page.screenshot({ path: join(shots, 'generator-run.png') });
  await result.getByRole('button', { name: 'CT-3' }).click();
  await page.getByRole('region', { name: 'Cenário CT-3' }).getByText('30 !== 25').waitFor();
  assert.match(await row('CT-1').innerText(), /Passou/);
  console.log('ok roda e liga o resultado');

  // A command that never ends.
  put('servidor.mjs', "import { writeFileSync } from 'node:fs';\nwriteFileSync('pid', String(process.pid));\nconsole.log('no ar');\nsetInterval(() => {}, 1000);\n");
  await page.getByRole('tab', { name: /Execuções/ }).click();
  await page.getByLabel('Comando de teste do projeto').fill('node servidor.mjs');
  // Without a place for the files, it cannot promise to run only these.
  assert.equal(await page.getByRole('radio', { name: 'Só os testes deste conjunto' }).isDisabled(), true);
  await reply(0);
  await button('Rodar os testes').click();
  await page.getByLabel('Saída, ao vivo').getByText('no ar').waitFor();
  await page.getByTestId('job').getByRole('button', { name: 'Parar' }).click();
  await result.getByRole('heading', { name: 'interrompida' }).waitFor();
  assert.throws(() => process.kill(Number(read('pid')), 0));
  await button('Voltar ao comando do node:test').click();
  console.log('ok para o que está rodando');

  // The changes in Git, and the history after opening again.
  execFileSync('git', ['init', '-q'], { cwd });
  put('.env', 'CHAVE=1');
  await page.keyboard.press('Control+n');
  await page.getByRole('radio', { name: 'Alterações do Git' }).check();
  await page.getByRole('checkbox', { name: 'src/cupom.js' }).waitFor();
  assert.equal(await page.getByRole('checkbox', { name: /^\.env/ }).isDisabled(), true);
  await page.getByRole('radio', { name: 'Descrição' }).check();
  await page.getByLabel('Descrição ou requisitos').fill('# Cupom\nO cupom vence em 30 dias.');
  assert.deepEqual(errors, []);
  await close();
  ({ app, page, errors, close } = await launchApp('ai-test-generator', profile));
  page.setDefaultTimeout(15_000);
  await page.getByRole('cell', { name: 'src/frete.js' }).waitFor();
  await page.screenshot({ path: join(shots, 'generator-project.png') });
  await page.keyboard.press('Control+n');
  assert.equal(await page.getByLabel('Descrição ou requisitos').inputValue(), '# Cupom\nO cupom vence em 30 dias.');
  await button('Criar vazio e escrever à mão').click();
  await page.getByRole('heading', { name: 'Cupom' }).waitFor();
  await button('Escrever um').click();
  await page.getByRole('region', { name: 'Cenário CT-4' }).waitFor();
  await page.getByRole('navigation').getByRole('button', { name: /frete\.js/ }).click();
  await row('CT-3').waitFor();
  assert.match(await row('CT-3').innerText(), /Falhou/);
  assert.deepEqual(errors, []);
  console.log('ok histórico');
} catch (error) {
  await page.screenshot({ path: join(shots, 'generator-failure.png') }).catch(() => {});
  throw error;
} finally {
  await close();
}
