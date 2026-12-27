// A program of Windows against its prototype: right, with planted defects, and reached through steps.
import assert from 'node:assert/strict';
import { copyOf, open } from './helpers.mjs';
import { endLoja, makeLoja, openLoja } from './loja.mjs';

const exe = makeLoja('Loja');
let loja = openLoja(exe, 'wpf');
const { page, errors, close, call, choosing, failed, shot } = await open();
const compare = async () => {
  await page.getByRole('button', { name: 'Comparar', exact: true }).click();
  await page.locator('.work-bar').waitFor();
  await page.locator('.work-bar').waitFor({ state: 'detached' });
};
const findings = () => page.locator('.finding').evaluateAll((cards) => cards.map((card) => `${card.querySelector('strong').innerText}: ${card.querySelector('.finding-text').innerText}`).sort());
const isOpen = async () => {
  for (let left = 60; left > 0; left -= 1) {
    if ((await call('listWindows')).some(({ program }) => program === 'Loja.exe')) return;
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error('A Loja não abriu.');
};
const reopen = async (...args) => {
  const gone = new Promise((done) => loja.once('exit', done));
  loja.kill();
  await gone;
  loja = openLoja(exe, ...args);
  await isOpen();
};
try {
  await choosing(`${copyOf('windows/prototype')}`);
  await page.getByRole('button', { name: 'Nova revisão' }).click();
  await page.getByRole('radio', { name: /Pasta/ }).check({ force: true });
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await isOpen();
  await page.getByRole('radio', { name: /Programa/ }).check({ force: true });
  await page.getByRole('button', { name: 'Atualizar a lista' }).click();
  await page.getByRole('radio', { name: /Loja de exemplo Loja\.exe/ }).click();
  await shot('windows-new');
  await page.getByRole('button', { name: 'Criar revisão' }).click();
  await page.getByRole('heading', { name: 'Pedidos' }).waitFor();
  await compare();
  assert.deepEqual([await findings(), await page.locator('.notes li').allInnerTexts()], [[], []]);
  await page.getByText('Nenhuma diferença. A tela está igual ao protótipo.').waitFor();
  await shot('windows-right');
  console.log('ok nenhum alarme em um programa igual ao protótipo');

  await reopen('wpf', 'defeitos');
  await compare();
  assert.deepEqual(await findings(), [
    'Botão “Novo pedido”: O fundo é #2563EB no lugar de #4F46E5',
    'Caixa com “Buscar cliente”: O espaço até Caixa com “Novo pedido” é de 36 px no lugar de 24 px',
    'Caixa de 624 × 1 perto de “R$ 80,00”: Não está na aplicação',
    'Imagem “Loja”: Não está na aplicação',
    'Texto “2 pedidos nesta semana”: Está escrito “2 pedidos neste mês”, e deveria ser “2 pedidos nesta semana”',
    'Texto “R$ 120,00”: As letras são mais finas que as do protótipo, em 700 (negrito)',
    'Título “Pedidos”: A fonte tem cerca de 24 px no lugar de 20 px',
  ]);
  await shot('windows-wrong');
  console.log('ok os defeitos plantados, com as medidas certas');

  // Made another way, it has other defects, and what is right goes on being right.
  await reopen('forms');
  await compare();
  const other = await findings();
  for (const wrong of ['Lista “Situação”: Está na aplicação', 'Imagem “Loja”: Não está', 'Campo “Buscar cliente”: A altura é de 26 px no lugar de 32 px']) assert.ok(other.some((text) => text.startsWith(wrong)), `${wrong}\n${other.join('\n')}`);
  for (const right of ['O fundo é', 'Título “Pedidos”: A fonte', 'Está escrito “Novo']) assert.ok(!other.some((text) => text.includes(right)), other.join('\n'));
  console.log('ok um programa em WinForms');

  // The window goes back to the size the user had.
  const { width, height } = (await call('listWindows')).find(({ program }) => program === 'Loja.exe');
  assert.deepEqual([width, height], [720, 480]);

  // As WPF does when the screen is off: comparing with nothing would give only false differences.
  await reopen('apagada');
  await compare();
  await page.getByText(/A imagem da janela saiu em branco/).first().waitFor();
  assert.deepEqual(await findings(), []);
  console.log('ok uma imagem em branco não é comparada');
  assert.deepEqual(errors, []);
} catch (error) {
  await failed(error, 'windows');
} finally {
  endLoja(exe);
  await close();
}
