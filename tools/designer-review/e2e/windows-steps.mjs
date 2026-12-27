// Steps in programs of Windows: a dialog that holds the program back, a list, a password that is never kept, and an AI that asks before it confirms.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { copyOf, open } from './helpers.mjs';
import { endLoja, makeLoja, openLoja } from './loja.mjs';

/** Runs inside the fake CLI. */
function answer(prompt) {
  const number = (text) => Number(new RegExp(`^\\[(\\d+)\\] ${text}`, 'm').exec(prompt)?.[1] ?? -1);
  if (number('button "Fechar"') < 0) return JSON.stringify({ action: 'click', element: number('button "Novo pedido"') });
  if (!prompt.includes('só pelo usuário')) return JSON.stringify({ action: 'type', element: Number(/^\[(\d+)\].*só o usuário preenche/m.exec(prompt)[1]), text: 'chute' });
  return JSON.stringify({ action: 'done' });
}
const at = (role, name, path = '') => ({ role, name, text: name, path, x: 0, y: 0 });
let count = 0;
const step = (what) => ({ id: `s${(count += 1)}`, risky: false, ...what });

const exe = makeLoja('LojaPassos');
const loja = openLoja(exe, 'forms');
const { page, errors, close, call, choosing, failed, profile } = await open({ ai: { provider: 'codex', answer } });
const gone = new Promise((done) => loja.once('exit', done));
try {
  await choosing(copyOf('windows/prototype'));
  const { id: choice } = await call('chooseReference', 'folder');
  let window;
  for (let left = 60; left > 0 && !window; left -= 1) window = (await call('listWindows')).find(({ program }) => program === 'LojaPassos.exe') ?? (await new Promise((done) => setTimeout(done, 250)));
  const project = await call('createProject', { name: 'Loja', reference: { choice }, target: { choice: window.id } });
  assert.deepEqual([project.target.kind, project.screens[0].url], ['window', 'program:here']);
  const compare = async (screen) => {
    await call('updateProject', project.id, { screens: [{ ...project.screens[0], ...screen }] });
    const run = await call('run', project.id, [project.screens[0].id], { links: true });
    return run.screens[0];
  };

  const result = await compare({
    steps: [
      step({ do: 'select', on: at('combobox', 'Situação'), value: 'Abertos' }),
      step({ do: 'type', on: at('textbox', 'Buscar cliente'), text: 'João & Zoë', secret: false }),
      step({ do: 'click', on: at('button', 'Novo pedido') }),
      step({ do: 'wait', text: 'Criar o pedido?', seconds: 5 }),
      step({ do: 'click', on: at('button', 'Confirmar') }),
      step({ do: 'wait', text: 'Pedido criado', seconds: 5 }),
    ],
  });
  assert.equal(result.error, null);
  const said = result.findings.map(({ text }) => text).join('\n');
  assert.match(said, /Está escrito “João & Zoë”/);
  assert.match(said, /Está escrito “Pedido criado”/);
  assert.ok(result.notes.includes('As ligações entre telas só são testadas em sites.'));
  console.log('ok lista, digitação e uma janela que prende o programa');

  // Another with the same title, which is not the one that was chosen.
  const second = openLoja(exe, 'wpf');
  for (let left = 60; left > 0 && (await call('listWindows')).filter(({ program }) => program === 'LojaPassos.exe').length < 2; left -= 1) await new Promise((done) => setTimeout(done, 250));
  const still = await compare({ steps: [] });
  assert.equal(still.error, null);
  assert.ok(still.findings.some(({ subject }) => subject === 'Lista “Situação”'));

  const lost = await compare({ steps: [step({ do: 'click', on: at('button', 'Não existe') })] });
  assert.match(lost.error, /Passo 1 \(Clicar em “Não existe”\): Não encontrei "Não existe" na janela\./);

  // Closed and opened again by the tool, which then comes up as the other kind.
  const again = compare({ url: 'program:again', steps: [step({ do: 'click', on: at('button', 'Novo pedido') }), step({ do: 'click', on: at('checkbox', 'Entregar em casa') }), step({ do: 'type', on: at('textbox', '', '#Senha'), text: 'nunca', secret: true })] });
  // Ending before it asks is a failure of its own, which would otherwise look like a long wait.
  await Promise.race([page.getByText(/^Digite em “campo de senha” na janela da aplicação e continue/).waitFor(), again.then(({ error }) => assert.fail(`Terminou sem pedir a senha: ${error}`))]);
  await gone;
  await call('goOn');
  const fresh = await again;
  assert.equal(fresh.error, null);
  assert.ok(fresh.findings.some(({ subject, property }) => subject === 'Caixa com “Nome do cliente”' && property === 'extra'), JSON.stringify(fresh.findings.map(({ subject, text }) => `${subject}: ${text}`)));
  const folder = join(profile.dataOf('designer-review'), 'reviews');
  for (const file of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.json'))) assert.ok(!readFileSync(join(folder, file), 'utf8').includes('nunca'), file);
  assert.equal(second.exitCode, null);
  console.log('ok aberto de novo sem fechar a outra janela igual, e a senha fica com o usuário');

  await call('updateProject', project.id, { screens: [{ ...project.screens[0], url: 'program:again', steps: [] }] });
  const found = await call('navigate', project.id, project.screens[0].id, 'A janela de novo pedido', { provider: 'codex', model: null, effort: null });
  assert.deepEqual(found.screens[0].steps.map((item) => [item.do, item.on.name]), [['click', 'Novo pedido']]);
  console.log('ok a IA acha o caminho e não digita senhas');
  assert.deepEqual(errors, []);
} catch (error) {
  await failed(error, 'windows-steps');
} finally {
  endLoja(exe);
  await close();
}
