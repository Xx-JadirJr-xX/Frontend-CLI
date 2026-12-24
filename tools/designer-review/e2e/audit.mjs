// The review of the whole prototype: the verdicts come from the measures, nothing is left out, and an agent can lead it from inside of the tool.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { fixture, open } from './helpers.mjs';
import { startSite } from './site.mjs';

const site = await startSite();
/** Runs inside the fake CLI. */
const answer = (prompt) => (/^Revise a aplicação inteira/.test(prompt) ? `Começando pela **${/acrescentou: (.*)/.exec(prompt)[1]}**.` : `Entendi: ${prompt}`);
const { app, page, errors, close, call, create, failed, profile, shot } = await open({ ai: { provider: 'codex', answer } });
try {
  const project = await create(fixture('canvas'), `${site.address}/pedidos`);
  const [list, order, badge, phone] = ['Lista de pedidos', 'Pedido', 'Selo', 'Pedidos no celular'].map((title) => project.screens.find((screen) => screen.title === title));
  await call('updateProject', project.id, { screens: project.screens.map((screen) => (screen.id === order.id ? { ...screen, url: `${site.address}/pedidos/104` } : screen)) });
  await page.reload();
  await page.getByRole('button', { name: /^Loja/ }).click();
  await page.getByRole('button', { name: 'Cobertura' }).click();
  const verdictOf = (title) => page.locator('.coverage-list li', { has: page.getByRole('button', { name: title, exact: true }) }).locator('.verdict').innerText();
  assert.deepEqual(await page.locator('.coverage-list .verdict').allInnerTexts(), Array(4).fill('Não verificada'));

  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0 });
  });
  let door;
  for (let left = 40; left > 0 && !door; left -= 1) door = JSON.parse(readFileSync(join(profile.root, 'running', 'designer-review.json'), 'utf8')).door ?? (await sleep(100));
  const socket = connect(door.pipe);
  const waiting = new Map();
  createInterface({ input: socket }).on('line', (line) => waiting.get(JSON.parse(line).id)(JSON.parse(line)));
  socket.write(`${JSON.stringify({ key: door.key, agent: 'Codex' })}\n`);
  let last = 0;
  const ask = async (action, input = {}) => {
    const { content, error } = await new Promise((done) => {
      waiting.set((last += 1), done);
      socket.write(`${JSON.stringify({ id: last, action, input: { review: project.id, ...input } })}\n`);
    });
    return error ? `ERRO ${error}` : content[0].text;
  };
  // The one of the phone is not compared again later, so the report may not show it.
  await ask('compare', { screens: [list.id, phone.id] });
  assert.match(await ask('coverage'), /Conforme: 1/);
  assert.match(await ask('mark', { board: badge.boardId, status: 'not_implemented', why: 'Não existe.' }), /ERRO Comece/);
  await ask('start_audit');
  // What was compared before does not count.
  assert.match(await ask('coverage'), /^Não verificada: 4/);
  assert.match(await ask('compare', { screens: [list.id, order.id] }), /Comparadas 2 telas/);
  assert.match(await ask('result', { screen: order.id }), /nenhuma diferença/);
  assert.match(await ask('mark', { board: list.boardId, status: 'not_implemented', why: 'Não existe.' }), /ERRO Esta tela já foi medida/);
  assert.match(await ask('finish', { summary: 'Está tudo igual ao protótipo.' }), /ERRO Faltam 2 telas/);
  await ask('mark', { board: badge.boardId, status: 'not_implemented', why: 'Procurei no menu e nas páginas, e não há.' });
  await ask('mark', { board: phone.boardId, status: 'not_verified', why: 'A janela não fica tão estreita.' });
  site.broken = true;
  await ask('compare', { screens: [list.id] });
  const told = await ask('result', { screen: list.id });
  const [, run] = /^Execução (\S+)\. /.exec(told);
  const number = Number(/^\[(\d+)\]/m.exec(told)[1]);
  assert.match(await ask('opine', { screen: list.id, run: 'outra', opinions: [{ number, verdict: 'noise', why: 'x' }] }), /ERRO A tela foi comparada de novo/);
  assert.match(await ask('opine', { screen: list.id, run, opinions: [{ number: 999, verdict: 'noise', why: 'x' }] }), /ERRO Estes números/);
  await ask('opine', { screen: list.id, run, opinions: [{ number, verdict: 'defect', why: 'A marca sumiu.' }], summary: 'Faltou a marca.' });
  assert.match(await ask('finish', { summary: 'A lista perdeu a marca.\nO resto está <b>bem</b>.' }), /Revisão terminada/);
  socket.end();
  await page.getByText('A lista perdeu a marca.').waitFor();
  assert.deepEqual([await verdictOf('Lista de pedidos'), await verdictOf('Pedido'), await verdictOf('Selo'), await verdictOf('Pedidos no celular')], ['Com diferenças', 'Conforme', 'Não implementada', 'Não verificada']);
  assert.match(await page.locator('.coverage-list li', { hasText: 'Com diferenças' }).innerText(), /é defeito/);
  await shot('coverage');
  console.log('ok cobertura pelas medidas, sem nenhuma tela de fora');

  const file = join(profile.root, 'relatorio.html');
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = async () => ({ filePath: path });
  }, file);
  await page.getByRole('button', { name: 'HTML' }).click();
  for (let left = 60; left > 0 && !existsSync(file); left -= 1) await sleep(100);
  await page.getByText(/^Relatório salvo/).waitFor();
  const html = readFileSync(file, 'utf8');
  for (const wanted of ['<h2>Cobertura</h2>', 'Não implementada', 'A janela não fica tão estreita.', '&#60;b&#62;bem', 'A marca sumiu.']) assert.ok(html.includes(wanted), wanted);
  assert.equal(html.match(/<img src="data:image\/png/g).length, 4);
  console.log('ok relatório do protótipo inteiro, juntando as execuções');

  // From inside of the tool, which needs the link that the workstation makes.
  await page.getByLabel(/^O que ela precisa saber/).fill('lista');
  await page.getByRole('button', { name: 'Revisar tudo' }).and(page.locator(':enabled')).click();
  await page.getByText(/Abra a Dev Workstation 0\.4\.0/).waitFor();
  mkdirSync(join(profile.root, 'agent'));
  for (const name of ['link.cmd', 'link']) writeFileSync(join(profile.root, 'agent', name), '');
  await page.getByRole('button', { name: 'Revisar tudo' }).click();
  await page.locator('.chat-lines strong', { hasText: 'lista' }).waitFor();
  // What was being written is still there after looking at a screen.
  await page.getByLabel('Mensagem para a IA').fill('Veja também o rodapé');
  await page.getByRole('button', { name: /^Selo/ }).first().click();
  await page.getByRole('button', { name: 'Cobertura' }).click();
  await page.getByLabel('Mensagem para a IA').focus();
  await page.keyboard.press('Enter');
  await page.getByText('Entendi: Veja também o rodapé').waitFor();
  await shot('coverage-chat');
  await page.reload();
  await page.getByRole('button', { name: /^Loja/ }).click();
  await page.getByRole('button', { name: 'Cobertura' }).click();
  await page.getByText('Entendi: Veja também o rodapé').waitFor();
  await page.getByRole('button', { name: 'Encerrar a conversa' }).click();
  await page.getByRole('button', { name: 'Revisar tudo' }).waitFor();
  assert.deepEqual(errors, []);
  console.log('ok conversa com o agente que conduz a revisão');
} catch (error) {
  await failed(error, 'audit');
} finally {
  site.close();
  await close();
}
