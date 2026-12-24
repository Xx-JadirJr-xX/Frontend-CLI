// An agent of outside uses the tool: finds the way to a screen, keeps it, compares and reads what is different. What it must not do is refused.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { fixture, open } from './helpers.mjs';
import { startSite } from './site.mjs';

const site = await startSite();
const { app, page, errors, close, call, failed, profile, shot } = await open();
const presence = () => JSON.parse(readFileSync(join(profile.root, 'running', 'designer-review.json'), 'utf8'));
/** The end of the bridge of the workstation. */
async function enter(key) {
  let door;
  for (let left = 40; left > 0 && !(door = presence().door); left -= 1) await sleep(100);
  const socket = connect(door.pipe);
  const waiting = new Map();
  createInterface({ input: socket }).on('line', (line) => {
    const told = JSON.parse(line);
    waiting.get(told.id)(told);
  });
  const closed = new Promise((done) => socket.once('close', done).on('error', () => {}));
  socket.write(`${JSON.stringify({ key: key ?? door.key, agent: 'Claude <b>Code' })}\n`);
  let last = 0;
  const ask = (action, input = {}) => new Promise((done) => {
    waiting.set((last += 1), done);
    socket.write(`${JSON.stringify({ id: last, action, input })}\n`);
  });
  /** What came back in words. Fails when the tool refused. */
  const text = async (...asked) => {
    const { content, error } = await ask(...asked);
    assert.equal(error, undefined, error);
    return content.filter(({ type }) => type === 'text').map(({ text: words }) => words).join('\n');
  };
  return { ask, text, closed, end: () => socket.end(), cancel: () => socket.write(`${JSON.stringify({ cancel: last })}\n`) };
}
const answers = (yes) => app.evaluate(({ dialog }, response) => {
  globalThis.asked = [];
  dialog.showMessageBox = async (...given) => (globalThis.asked.push(given.at(-1)), { response });
}, yes ? 0 : 1);
const asked = () => app.evaluate(() => globalThis.asked.map(({ message, detail }) => `${message}\n${detail}`));

try {
  await (await enter('outra')).closed;
  const agent = await enter();
  assert.match(await agent.text('reviews'), /Nenhuma revisão/);
  const wanted = { name: 'Loja', prototype: fixture('canvas'), application: `${site.address}/` };
  await answers(false);
  assert.match((await agent.ask('create_review', wanted)).error, /não permitiu/);
  assert.match((await agent.ask('create_review', { ...wanted, prototype: 'C:\\nada.zip' })).error, /Não há nada/);
  assert.match((await agent.ask('create_review', { ...wanted, application: 'Janela que não existe' })).error, process.platform === 'win32' ? /Nenhuma janela/ : /Só dá para comparar programas no Windows/);
  assert.match((await agent.ask('create_review', { name: 'x' })).error, /prototype/);
  assert.deepEqual(await call('listProjects'), []);
  await answers(true);
  const made = await agent.text('create_review', wanted);
  assert.match((await asked())[0], /^Claude bCode quer criar a revisão “Loja”/);
  const [{ id: review }] = await call('listProjects');
  const { project } = await call('openProject', review);
  for (const { id, title } of project.screens) assert.ok(made.includes(`- ${id}: “${title}”`));
  await page.getByRole('button', { name: /^Loja/ }).waitFor();
  console.log('ok revisão criada pelo agente, só com a permissão do usuário');

  const orders = project.screens.find(({ title }) => title === 'Lista de pedidos');
  const at = (text, name) => Number(new RegExp(`^\\[(\\d+)\\] ${name}`, 'm').exec(text)?.[1] ?? -1);
  let seen = await agent.text('open', { review, screen: orders.id, side: 'application' });
  await page.getByText('Claude bCode está usando a aplicação').waitFor();
  await shot('agent');
  assert.match((await agent.ask('act', { action: 'type', element: at(seen, 'textbox "Senha"'), text: 'chute' })).error, /só pelo usuário/);
  // Another conversation has nothing of this one: neither what is open nor the permission.
  const other = await enter();
  assert.match((await other.ask('look')).error, /Não há nada aberto/);
  await answers(false);
  assert.match((await other.ask('review', { review })).error, /não permitiu/);
  await answers(true);
  assert.match((await other.ask('open', { review, screen: orders.id, side: 'prototype' })).error, /Outro agente/);
  other.end();
  await agent.text('act', { action: 'type', element: at(seen, 'textbox "Nome"'), text: 'Maria' });
  // Giving up on the request gives up on waiting for the user.
  const forgotten = agent.ask('act', { action: 'ask_user', element: at(seen, 'textbox "Senha"') });
  await page.getByText(/^Digite em “Senha/).waitFor();
  agent.cancel();
  assert.ok((await forgotten).error);
  await page.getByText('Claude bCode está usando a aplicação').waitFor();
  seen = await agent.text('look');
  const secret = agent.text('act', { action: 'ask_user', element: at(seen, 'textbox "Senha"') });
  await page.getByText(/^Digite em “Senha/).waitFor();
  await call('goOn');
  seen = await secret;
  assert.match(seen, /textbox "Nome" valor: "Maria"/);
  await answers(false);
  assert.match((await agent.ask('act', { action: 'click', element: at(seen, 'button "Continuar"') })).error, /não permitiu/);
  await answers(true);
  seen = await agent.text('act', { action: 'click', element: at(seen, 'button "Continuar"') });
  assert.match(seen, /button "Conta"/);
  assert.match((await agent.ask('act', { action: 'go', text: 'https://example.com/' })).error, /mesmo site/);
  assert.match(await agent.text('act', { action: 'go', text: '/pedidos/104' }), /pedidos\/104/);
  await agent.text('act', { action: 'go', text: '/pedidos' });
  // What the user allowed once would now happen each time, so it is asked.
  await answers(false);
  assert.match((await agent.ask('keep_steps')).error, /não quis guardar/);
  await answers(true);
  await agent.text('keep_steps');
  assert.match((await asked())[0], /repetidos a cada comparação:\nClicar em “Continuar”/);
  await agent.text('open', { review, screen: orders.id, side: 'application', from_start: true });
  await answers(false);
  assert.match((await agent.ask('keep_steps')).error, /Os de antes continuam/);
  assert.match((await asked())[0], /serão trocados:\nDigitar “Maria”/);
  await answers(true);
  await agent.text('close');
  const kept = (await call('openProject', review)).project.screens.find(({ id }) => id === orders.id).steps;
  assert.deepEqual(kept.map((step) => step.do), ['type', 'type', 'click', 'open', 'open']);
  assert.equal(kept[1].text, '');
  console.log('ok caminho achado e guardado, com a senha digitada só pelo usuário');

  // A simpler way, without the password: the page is reached by its address.
  await call('updateProject', review, { screens: project.screens.map((screen) => (screen.id === orders.id ? { ...screen, url: `${site.address}/pedidos` } : screen)) });
  assert.match(await agent.text('compare', { review, screens: [orders.id] }), /“Lista de pedidos”: nenhuma diferença\./);
  site.broken = true;
  assert.match(await agent.text('compare', { review, screens: [orders.id] }), /“Lista de pedidos”: \d+ diferenças/);
  assert.match(await agent.text('result', { review, screen: orders.id }), /Botão “Novo pedido”: .*#4353C4/);
  // Accepting says that it is a defect. Only what is ignored is left out, and that is told.
  await call('decide', review, orders.id, (await call('getRun', review, (await call('openProject', review)).runs[0].id)).screens[0].findings[0].key, { status: 'accepted', measured: '' });
  assert.doesNotMatch(await agent.text('result', { review, screen: orders.id }), /ignorar/);
  const { runs: [{ id: runId }] } = await call('openProject', review);
  const { screens: [{ findings }] } = await call('getRun', review, runId);
  for (const { key, expected, actual } of findings) await call('decide', review, orders.id, key, { status: 'ignored', measured: `${expected ?? ''} → ${actual ?? ''}` });
  assert.match(await agent.text('result', { review, screen: orders.id }), /nenhuma diferença além das \d+ que o usuário escolheu ignorar/);
  const { content } = await agent.ask('picture', { review, screen: orders.id, image: 'application' });
  assert.equal(Buffer.from(content[0].data, 'base64').subarray(1, 4).toString(), 'PNG');
  assert.match((await agent.ask('result', { review, screen: project.screens.find(({ id }) => id !== orders.id).id })).error, /ainda não foi comparada/);
  const { text: failedText } = (await agent.ask('compare', { review, screens: [project.screens.find(({ title }) => title === 'Selo').id] })).content[0];
  assert.match(failedText, /Comparadas 1 telas/);
  console.log('ok comparação lida pelo agente, com as medidas');

  // The user is the one who decides, and nothing stays open when the agent leaves.
  await agent.text('open', { review, screen: orders.id, side: 'prototype' });
  await page.getByRole('button', { name: 'Parar' }).click();
  await page.locator('.work-bar').waitFor({ state: 'detached' });
  assert.match((await agent.ask('look')).error, /Não há nada aberto/);
  await agent.text('open', { review, screen: orders.id, side: 'application' });
  agent.end();
  await page.locator('.work-bar').waitFor({ state: 'detached' });
  console.log('ok o usuário interrompe, e tudo fecha quando o agente sai');
  assert.deepEqual(errors, []);
} catch (error) {
  await failed(error, 'agent');
} finally {
  site.close();
  await close();
}
