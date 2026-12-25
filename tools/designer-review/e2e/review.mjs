// The whole way through the interface: a prototype, a comparison with nothing to say, defects, decisions and reports.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { copyOf, newFolder, open } from './helpers.mjs';
import { startSite } from './site.mjs';

const site = await startSite();
const { app, page, errors, close, choosing, failed, shot } = await open();
const finding = (text) => page.locator('.finding', { hasText: text });
const compare = async () => {
  await page.getByRole('button', { name: 'Comparar', exact: true }).click();
  await page.locator('.work-bar').waitFor();
  await page.locator('.work-bar').waitFor({ state: 'detached' });
};
try {
  await page.getByRole('button', { name: 'Nova revisão' }).click();
  await choosing(copyOf('canvas'));
  await page.getByRole('radio', { name: /Pasta/ }).check({ force: true });
  await page.getByRole('button', { name: 'Criar revisão' }).click();
  await page.getByRole('alert').getByText('Escolha o protótipo.').waitFor();
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Endereço da aplicação').fill(`${site.address}/pedidos`);
  await page.getByLabel('Nome da revisão').fill('Minha loja');
  // Going to look at something else loses nothing of what was filled in.
  await page.getByRole('button', { name: 'Todas as revisões' }).click();
  await page.getByRole('button', { name: 'Nova revisão' }).click();
  assert.equal(await page.getByLabel('Nome da revisão').inputValue(), 'Minha loja');
  assert.equal(await page.getByLabel('Endereço da aplicação').inputValue(), `${site.address}/pedidos`);
  await page.getByRole('button', { name: 'Criar revisão' }).click();
  await page.getByRole('heading', { name: 'Lista de pedidos' }).waitFor();
  await page.getByRole('img', { name: 'Tela Lista de pedidos' }).waitFor();
  assert.deepEqual(await page.locator('.screen-name').allInnerTexts(), ['Lista de pedidos\n1280 × 800', 'Pedido\n1280 × 800', 'Selo\n120 × 40', 'Pedidos no celular\n390 × 844']);
  await shot('new');
  console.log('ok protótipo lido, com as telas nos tamanhos certos');

  await compare();
  await page.getByText('Nenhuma diferença. A tela está igual ao protótipo.').waitFor();
  await page.getByLabel('Igual ao protótipo').waitFor();
  await page.getByText('0% da imagem é diferente').waitFor();
  console.log('ok nenhum alarme na versão certa');

  site.broken = true;
  await compare();
  const found = await page.locator('.finding').evaluateAll((cards) => cards.map((card) => `${card.querySelector('strong').innerText}: ${card.querySelector('.finding-text').innerText}`));
  assert.deepEqual(found.sort(), [
    'Botão “Novo pedido”: A fonte tem 14 px no lugar de 16 px',
    'Botão “Novo pedido”: O fundo é #4353C4 no lugar de #4F46E5',
    'Caixa com “Ana & filhos”: O espaço até Botão “Novo pedido” é de 32 px no lugar de 24 px',
    'Imagem “Loja”: Não está na aplicação',
    'Texto “3 pedidos nesta semana”: Está escrito “3 pedidos neste mês”, e deveria ser “3 pedidos nesta semana”',
  ]);
  assert.equal(await page.locator('.finding em').count(), 5);
  await finding('O fundo é').getByRole('button').first().click();
  await page.locator('.sides .mark[data-selected]').nth(1).waitFor();
  assert.equal(await page.locator('.piece').count(), 2);
  await shot('findings');
  console.log('ok os defeitos plantados, com as medidas certas');

  await page.getByLabel('Comentário').fill('Usar o azul da marca');
  await page.getByRole('button', { name: 'Aceitar, é para corrigir' }).click();
  await finding('O fundo é').waitFor({ state: 'detached' });
  await finding('Está escrito').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Ignorar', exact: true }).click();
  await page.getByRole('radio', { name: 'Ignorados 1' }).waitFor();
  await page.getByRole('radio', { name: 'Aceitos 1' }).click();
  await finding('Tem comentário').waitFor();
  await page.getByRole('radio', { name: 'Abertos 3' }).click();
  for (const view of ['Sobreposto', 'Diferença', 'Lado a lado']) {
    await page.getByRole('radio', { name: view }).click();
    await shot(view === 'Sobreposto' ? 'over' : view === 'Diferença' ? 'difference' : 'sides');
  }
  console.log('ok aceitar, ignorar e comentar');

  const folder = newFolder();
  for (const [name, file] of [['HTML', 'relatorio.html'], ['Markdown', 'relatorio.md']]) {
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ filePath });
    }, join(folder, file));
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByText(`Relatório salvo em ${join(folder, file)}`).waitFor();
  }
  const markdown = readFileSync(join(folder, 'relatorio.md'), 'utf8');
  assert.match(markdown, /4 achados, e 1 ignorado/);
  assert.match(markdown, /\*\*Botão “Novo pedido”\*\*: O fundo é \\#4353C4 no lugar de \\#4F46E5 \(alta, em \d+, \d+, novo\)\n {2}- Comentário: Usar o azul da marca/);
  assert.ok(!markdown.includes('neste mês'));
  const html = readFileSync(join(folder, 'relatorio.html'), 'utf8');
  assert.equal(html.match(/data:image\/png;base64/g).length, 2);
  assert.ok(html.includes('Usar o azul da marca'));
  console.log('ok relatório em HTML e Markdown');

  site.broken = false;
  await compare();
  await page.getByRole('radio', { name: 'Resolvidos 5' }).click();
  assert.equal(await page.locator('.finding').count(), 5);
  console.log('ok o que foi corrigido aparece como resolvido');

  // An area to leave out, drawn over the prototype.
  site.broken = true;
  await compare();
  await page.getByRole('radio', { name: /Abertos/ }).click();
  // Leaving in the middle of a comment keeps it.
  await finding('O espaço até').getByRole('button').first().click();
  await page.getByLabel('Comentário').fill('Conferir com o time');
  await page.keyboard.press('Alt+Home');
  await page.getByRole('button', { name: /^Minha loja/ }).click();
  await finding('O espaço até').getByText('Tem comentário').waitFor();
  await page.getByRole('button', { name: 'Ignorar uma área' }).click();
  const box = await page.locator('.sides .shot').first().boundingBox();
  await page.mouse.move(box.x + 2, box.y + 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.08, { steps: 4 });
  await page.mouse.up();
  await page.getByText('A área será ignorada').waitFor();
  await compare();
  await page.getByRole('radio', { name: /Abertos/ }).click();
  await finding('O espaço até').waitFor();
  assert.equal(await finding('Imagem “Loja”').count(), 0);
  // The comments and what was ignored are still there.
  await page.getByRole('radio', { name: 'Ignorados 1' }).waitFor();
  await page.getByRole('radio', { name: 'Aceitos 1' }).waitFor();
  console.log('ok área ignorada, e as decisões continuam');

  // With the open screen taken out, the icon of the screens still leads to one.
  const [toScreens, toReference] = ['Telas', 'Protótipo e aplicação'].map((name) => page.getByRole('button', { name, exact: true }));
  const seal = page.locator('.boards > li', { has: page.getByText('Selo', { exact: true }) });
  await page.locator('.screen-name', { hasText: 'Selo' }).click();
  await page.getByRole('heading', { name: 'Selo' }).waitFor();
  await toReference.click();
  await seal.getByRole('button', { name: 'Tirar da revisão' }).click();
  await seal.getByRole('button', { name: 'Pôr na revisão' }).waitFor();
  await toScreens.click();
  await page.getByRole('heading', { name: 'Lista de pedidos' }).waitFor({ timeout: 10_000 });
  assert.equal(await toScreens.getAttribute('aria-current'), 'page');
  await toReference.click();
  await seal.getByRole('button', { name: 'Pôr na revisão' }).click();
  // A screen that is added opens by itself.
  await page.getByRole('heading', { name: 'Selo' }).waitFor();
  await toReference.click();
  console.log('ok a tela aberta sai da revisão, e o ícone leva a outra');

  // Each one is only drawn once it comes into view, and the last ones start below a small window.
  await page.locator('.board-picture').last().scrollIntoViewIfNeeded();
  await page.getByRole('img', { name: 'Tela Pedidos no celular' }).waitFor();
  await shot('reference');
  // A long name takes nothing from the search beside it, and the keyboard stays where it was.
  await page.getByLabel('Nome da revisão').fill('Loja com um nome comprido '.repeat(7));
  await page.getByRole('button', { name: 'Cobertura' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Cobertura' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Cobertura');
  await page.locator('.titlebar-name', { hasText: 'comprido' }).waitFor();
  assert.ok(await page.evaluate(() => document.querySelector('.titlebar-search').getBoundingClientRect().right <= document.querySelector('.titlebar').getBoundingClientRect().right));
  await page.getByRole('button', { name: 'Todas as revisões' }).click();
  await page.getByText('4 telas').waitFor();

  // A review that was made and could not be opened leaves the form as it was. Nothing opens after this.
  await page.getByRole('button', { name: 'Nova revisão' }).click();
  assert.equal(await page.getByLabel('Nome da revisão').inputValue(), '');
  await page.getByRole('radio', { name: /Pasta/ }).check({ force: true });
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Endereço da aplicação').fill(site.address);
  await page.getByLabel('Nome da revisão').fill('Outra loja');
  await app.evaluate(({ ipcMain }) => ipcMain.removeHandler('designer-review:open-project'));
  await page.getByRole('button', { name: 'Criar revisão' }).click();
  await page.getByRole('alert').waitFor();
  assert.equal(await page.getByLabel('Nome da revisão').inputValue(), 'Outra loja');
  assert.equal(await page.getByLabel('Endereço da aplicação').inputValue(), site.address);
  console.log('ok o formulário continua preenchido se a revisão não abrir');
  assert.deepEqual(errors, []);
} catch (error) {
  await failed(error, 'review');
} finally {
  site.close();
  await close();
}
