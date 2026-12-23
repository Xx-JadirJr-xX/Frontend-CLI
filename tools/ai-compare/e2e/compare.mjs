// A whole comparison: three participants, one failing and one stopped halfway, then the choice, the judge, the scoreboard and the export.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const profile = fakeProfile({ codex: read('./fake-codex.cjs'), claude: read('../../../testing/fake-claude.cjs') });
let { app, page, errors, close } = await launchApp('ai-compare', profile);
page.setDefaultTimeout(15_000);
const shot = (name) => page.screenshot({ path: join(shots, `ai-compare-${name}.png`) });
const field = (name) => page.getByLabel(name, { exact: true });
const column = (name) => page.locator('.answer').filter({ has: page.getByRole('heading', { name }) });
const tidy = (text) => text.replaceAll('\u00a0', ' ');

try {
  await page.getByRole('heading', { name: 'Nova comparação' }).waitFor();
  // One of each AI to begin with.
  await field('IA do participante 2').waitFor();
  assert.deepEqual([await field('IA do participante 1').inputValue(), await field('IA do participante 2').inputValue()].sort(), ['claude', 'codex']);
  await field('IA do participante 1').selectOption('codex');
  await field('Esforço do participante 1').selectOption('low');
  await field('IA do participante 2').selectOption('codex');
  await field('Modelo do participante 2').selectOption('gpt-certo');
  await field('Esforço do participante 2').selectOption('low');
  await page.getByText('Há dois participantes iguais.').waitFor();
  await field('Modelo do participante 2').selectOption('gpt-falho');
  await page.getByRole('button', { name: 'Adicionar participante' }).click();
  await field('IA do participante 3').selectOption('codex');
  await field('Modelo do participante 3').selectOption('gpt-lento');
  await page.getByRole('button', { name: 'Adicionar participante' }).click();
  await field('IA do participante 4').selectOption('claude');
  await page.getByText('3 perguntas na sua conta do Codex').waitFor();
  await page.getByText('1 pergunta na sua conta do Claude').waitFor();
  await page.getByText('Escreva o pedido.').waitFor();
  assert.ok(await page.getByRole('button', { name: 'Comparar', exact: true }).isDisabled());

  const table = join(profile.root, 'tabela.csv');
  writeFileSync(table, 'uf;valor');
  await app.evaluate(({ dialog }, path) => (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })), table);
  await page.getByRole('button', { name: 'Anexar' }).click();
  await page.locator('.files', { hasText: 'tabela.csv' }).waitFor();
  await field('Tipo de pedido').selectOption('explain');
  await field('Pedido').fill('Explique como calcular o frete');
  await shot('new');
  await page.keyboard.press('Control+Enter');

  const [good, bad, slow, claude] = ['Certo 1', 'Falho 1', 'Lento 1', 'Modelo C'].map(column);
  await good.getByText('Concluída').waitFor();
  await bad.getByText('Falhou').waitFor();
  await claude.getByText('Concluída').waitFor();
  await slow.getByText('Linha 40 da resposta demorada.').waitFor();
  assert.match(await bad.innerText(), /Limite de uso atingido[\s\S]*Comecei a/);
  assert.match(await good.innerText(), /Arquivos: tabela\.csv/);
  assert.match(tidy(await good.innerText()), /1,2 mil → 80 tokens[\s\S]*custo não informado/);
  assert.match(tidy(await claude.innerText()), /≈ US\$ 0,002/);
  await shot('running');
  await slow.getByRole('button', { name: 'Parar' }).click();
  await slow.getByText('Parada', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Parar todas' }).waitFor({ state: 'detached' });
  console.log('ok quatro ao mesmo tempo, uma falha e outra é parada');

  // Both reach the end together, though one is much longer.
  const atEnd = (body) => body.locator('.answer-body').evaluate((element) => element.scrollHeight > element.clientHeight && element.scrollTop + element.clientHeight >= element.scrollHeight - 2);
  await good.locator('.answer-body').evaluate((element) => element.scrollTo(0, element.scrollHeight));
  await page.waitForTimeout(300);
  assert.ok(await atEnd(slow));
  await page.getByRole('button', { name: 'Rolar juntas' }).click();
  await good.locator('.answer-body').evaluate((element) => element.scrollTo(0, 0));
  await page.waitForTimeout(300);
  assert.ok(await atEnd(slow));
  console.log('ok rolagem conjunta');

  await page.keyboard.press('Control+D');
  await field('Resposta da direita').selectOption({ label: 'Claude · Modelo C · Padrão' });
  await page.locator('.difference-rows [data-kind="left"]', { hasText: 'O frete é por peso total.' }).waitFor();
  await shot('differences');
  await page.keyboard.press('Control+D');
  await page.getByRole('button', { name: 'Texto', exact: true }).click();
  await good.getByText('```ts').waitFor();
  await page.getByRole('button', { name: 'Texto', exact: true }).click();
  console.log('ok diferenças e texto');

  assert.equal(await bad.getByRole('button', { name: 'Escolher' }).count(), 0);
  await good.getByRole('button', { name: 'Escolher' }).click();
  await field('Por quê').fill('Mais completa');
  await page.getByRole('button', { name: 'Pedir a uma IA' }).click();
  await field('IA de quem avalia').selectOption('codex');
  await field('Critérios, um por linha').fill('Correção\nClareza');
  await shot('judge');
  await page.getByRole('button', { name: 'Avaliar', exact: true }).click();
  await page.locator('.opinion').waitFor();
  assert.match(await page.locator('.opinion').innerText(), /A melhor para ela: Codex · Certo 1 · Leve\. Explica melhor\./);
  assert.match(await page.locator('.opinion tr[data-best]').innerText(), /Certo 1 · Leve\s+9\s+9\s+9/);
  await shot('judged');
  console.log('ok escolha e avaliação às cegas');

  const target = join(profile.root, 'saida.md');
  await app.evaluate(({ dialog }, path) => (dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })), target);
  await page.keyboard.press('Control+E');
  await page.getByText('Comparação exportada.').waitFor();
  const document = tidy(readFileSync(target, 'utf8'));
  const [{ id }] = await page.evaluate(() => window.app.listComparisons());
  const saved = await page.evaluate((key) => window.app.getComparison(key), id);
  assert.deepEqual(saved.answers.map(({ status }) => status), ['done', 'failed', 'stopped', 'done']);
  assert.equal(saved.verdict.note, 'Mais completa');
  for (const { text } of saved.answers) assert.ok(document.includes(tidy(text)));
  assert.match(document, /\*\*Codex · Certo 1 · Leve\*\*\n\n> Mais completa/);
  assert.match(document, /\| Codex · Certo 1 \| Leve \| Concluída \| [^|]+ \| 1\.200 \| 80 \| não informa \|/);
  assert.ok(!document.includes(profile.root));
  console.log('ok exportação igual ao que foi guardado');

  await page.getByRole('button', { name: 'Placar' }).click();
  const row = async (name) => tidy(await page.locator('.scoreboard tbody tr', { hasText: name }).innerText()).split(/\s*\t\s*/);
  assert.deepEqual((await row('Certo 1')).slice(1, 5), ['Leve', '100% 1 de 1', '0', '1 de 1']);
  assert.deepEqual((await row('Modelo C')).slice(1, 5), ['Padrão', '0% 0 de 1', '0', '0 de 1']);
  assert.deepEqual([(await row('Falho 1'))[2], (await row('Falho 1')).at(-1)], ['— 0 de 0', '1']);
  await shot('scoreboard');
  await field('Tipo de pedido').selectOption('code');
  await page.getByText('Nada para contar ainda.').waitFor();
  console.log('ok placar');

  // What was being written is there when it opens again, and so is the history.
  await page.getByRole('button', { name: 'Nova comparação' }).click();
  await field('Pedido').fill('Um pedido que ainda não terminei');
  await page.waitForTimeout(600);
  assert.deepEqual(errors, []);
  await close();
  ({ app, page, errors, close } = await launchApp('ai-compare', profile));
  page.setDefaultTimeout(15_000);
  assert.equal(await field('Pedido').inputValue(), 'Um pedido que ainda não terminei');
  await field('Buscar no histórico').fill('nada disso');
  await page.getByText('Nada encontrado.').waitFor();
  await field('Buscar no histórico').fill('COMO calcular');
  await page.locator('.history li button', { hasText: 'Explique como calcular o frete' }).click();
  await column('Certo 1').getByRole('button', { name: 'A melhor' }).waitFor();
  assert.equal(await field('Por quê').inputValue(), 'Mais completa');
  // Asking again puts the old request in the form, but not over another without a question.
  await page.getByRole('button', { name: 'Repetir' }).click();
  await shot('confirm');
  await page.getByRole('button', { name: 'Trocar' }).click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Pedido"]')?.value === 'Explique como calcular o frete');
  await page.locator('.files', { hasText: 'tabela.csv' }).waitFor();
  assert.equal(await field('Modelo do participante 3').inputValue(), 'gpt-lento');
  // A picture from the clipboard, which has no file of its own.
  await field('Pedido').evaluate((element, bytes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' }));
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
  }, [...readFileSync(new URL('../assets/icon.png', import.meta.url))]);
  await page.locator('.files img').waitFor();
  await field('Buscar no histórico').fill('');
  await page.locator('.history li button').click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot('dark');
  await page.getByRole('button', { name: 'Excluir' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await page.getByText('As comparações ficam guardadas aqui.').waitFor();
  assert.deepEqual(errors, []);
  console.log('ok rascunho, histórico, repetição e exclusão');
} catch (error) {
  await shot('failure').catch(() => {});
  throw error;
} finally {
  await close();
}
