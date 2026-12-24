// Steps recorded in the window of the application, repeated, and the states made from a screen. A password is never kept.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, open } from './helpers.mjs';
import { startSite } from './site.mjs';

const SECRET = 'segredo-do-usuario';
const site = await startSite();
const { app, page, errors, close, call, create, failed, profile, shot } = await open();
/** The window of the application, once it is open. */
const siteWindow = async (action) => {
  const opened = app.waitForEvent('window', { predicate: async (window) => (await window.waitForURL(/^http/, { timeout: 15_000 }).then(() => true, () => false)) });
  await action();
  return opened;
};
/**
 * A click where someone sees the element. The window is made smaller to fit the screen, and Playwright
 * does not take that into account.
 */
const press = async (locator) => {
  const { x, y, width, height } = await locator.boundingBox();
  await app.evaluate(async ({ BrowserWindow }, at) => {
    const window = BrowserWindow.getAllWindows().find(({ webContents }) => webContents.getURL().startsWith('http'));
    const [inside, room] = [await window.webContents.executeJavaScript('[innerWidth, innerHeight]'), window.getContentSize()];
    const scale = Math.min(1, room[0] / inside[0], room[1] / inside[1]);
    for (const type of ['mouseDown', 'mouseUp']) window.webContents.sendInputEvent({ type, x: Math.round(at.x * scale), y: Math.round(at.y * scale), button: 'left', clickCount: 1 });
  }, { x: x + width / 2, y: y + height / 2 });
};
try {
  // A small screen, whatever the one of this machine: the window of the application does not fit in it.
  await app.evaluate(({ screen }) => {
    screen.getPrimaryDisplay = () => ({ workAreaSize: { width: 1024, height: 720 } });
  });
  const project = await create(fixture('canvas'), `${site.address}/`);
  await page.reload();
  await page.getByRole('button', { name: /^Loja/ }).click();
  await page.getByRole('tab', { name: 'Passos' }).click();
  const outside = await siteWindow(() => page.getByRole('button', { name: 'Gravar navegando' }).click());
  await page.getByRole('heading', { name: 'Gravando' }).waitFor();
  await press(outside.getByLabel('Nome'));
  await outside.keyboard.type('Maria', { delay: 10 });
  await press(outside.getByLabel('Senha'));
  await outside.keyboard.type(SECRET);
  await press(outside.getByRole('button', { name: 'Continuar' }));
  await outside.waitForURL(/pedidos$/);
  await press(outside.getByRole('button', { name: 'Conta' }));
  await page.locator('.steps li').nth(3).waitFor();
  const steps = ['Digitar “Maria” em “Nome”', 'Você digita em “Senha”', 'Clicar em “Continuar”', 'Clicar em “Conta”'];
  assert.deepEqual(await page.locator('.steps li > span:first-child').allInnerTexts(), steps);
  await shot('recording');
  await page.getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('heading', { name: 'Gravando' }).waitFor({ state: 'detached' });
  await page.getByRole('tab', { name: 'Passos 4' }).waitFor();
  // Not in any file of the tool.
  const files = readdirSync(join(profile.dataOf('designer-review'), 'reviews'), { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.json'));
  assert.ok(files.length > 0);
  for (const file of files) assert.ok(!readFileSync(join(profile.dataOf('designer-review'), 'reviews', file), 'utf8').includes(SECRET), file);
  console.log('ok clique, digitação e troca de tela gravados, sem a senha');

  // The menu is open on the application, and has to be opened on the prototype as well.
  const [{ steps: recorded }] = (await call('openProject', project.id)).project.screens;
  assert.deepEqual(recorded.map((step) => [step.do, step.on.role, step.risky]), [['type', 'textbox', false], ['type', 'textbox', false], ['click', 'button', false], ['click', 'button', false]]);
  const again = await siteWindow(() => page.getByRole('button', { name: 'Comparar', exact: true }).click());
  await page.getByText('Digite em “Senha” na janela da aplicação e continue.').waitFor();
  assert.equal(await again.getByLabel('Nome').inputValue(), 'Maria');
  await again.keyboard.type('outra-senha');
  assert.equal(await again.getByLabel('Senha').inputValue(), 'outra-senha');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.locator('.finding', { hasText: 'Meu perfil' }).first().waitFor();
  console.log('ok passos repetidos, com a senha pedida de novo');

  // The mouse goes to the right place too, and is still there when the window takes its real size for the picture.
  const under = { do: 'hover', id: 'h', risky: false, on: { role: 'link', name: 'Abrir 104', text: 'Abrir 104', path: '', x: 0, y: 0 } };
  site.hover = true;
  await call('updateProject', project.id, { screens: [{ ...project.screens[0], referenceSteps: [under], steps: [...recorded.slice(0, 3), under] }] });
  const hovering = await siteWindow(() => page.getByRole('button', { name: 'Comparar', exact: true }).click());
  await page.getByText('Digite em “Senha” na janela da aplicação e continue.').waitFor();
  await hovering.keyboard.type('outra-senha');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.locator('.work-bar').waitFor({ state: 'detached' });
  const { runs: [latest] } = await call('openProject', project.id);
  const [hovered] = (await call('getRun', project.id, latest.id)).screens;
  assert.deepEqual([hovered.error, hovered.findings.map(({ subject, text }) => `${subject}: ${text}`)], [null, []]);
  site.hover = false;
  console.log('ok o mouse no lugar certo em uma janela reduzida');

  await call('updateProject', project.id, { screens: [{ ...project.screens[0], url: `${site.address}/pedidos` }] });
  await page.getByRole('button', { name: 'Todas as revisões' }).click();
  await page.getByRole('button', { name: /^Loja/ }).click();
  // The key does nothing until the review is open.
  await page.getByRole('button', { name: 'Comparar', exact: true }).waitFor();
  await page.keyboard.press('F5');
  await page.locator('.work-bar').waitFor();
  await page.locator('.work-bar').waitFor({ state: 'detached' });
  await page.getByText('Nenhuma diferença. A tela está igual ao protótipo.').waitFor();
  for (const [action, name] of [['click', 'Conta'], ['focus', 'Conta'], ['hover', 'Abrir 104']]) {
    await page.locator('.screen-row').first().click();
    await page.getByRole('tab', { name: 'Passos' }).click();
    await page.getByLabel('Estado').selectOption(action);
    await page.getByLabel('Elemento').selectOption({ label: name });
    await page.getByRole('button', { name: 'Criar', exact: true }).click();
    await page.locator('.steps li').nth(1).waitFor();
  }
  assert.deepEqual((await page.locator('.screen-name').allInnerTexts()).map((text) => text.split('\n')[0]), ['Lista de pedidos', 'Lista de pedidos: mouse em cima em Abrir 104', 'Lista de pedidos: com o foco em Conta', 'Lista de pedidos: depois do clique em Conta']);
  await page.keyboard.press('Shift+F5');
  await page.locator('.work-bar').waitFor();
  await page.locator('.work-bar').waitFor({ state: 'detached' });
  const { runs } = await call('openProject', project.id);
  const run = await call('getRun', project.id, runs[0].id);
  const told = run.screens.map(({ title, error, findings }) => [title.split(': ')[1] ?? '', error, ...findings.map(({ subject, text }) => `${subject}: ${text}`)]);
  assert.deepEqual(told, [
    ['', null],
    // The prototype has another colour for a link under the mouse, and this application does not.
    ['mouse em cima em Abrir 104', null, 'Link “Abrir 104”: A cor do texto é #4F46E5 no lugar de #312E81'],
    ['com o foco em Conta', null],
    ['depois do clique em Conta', null],
  ]);
  await shot('states');
  console.log('ok estados com clique, foco e mouse, nos dois lados');

  // The shortcut does what the page says: without testing the links, nothing is clicked.
  await page.getByLabel('Testar as ligações entre telas').uncheck();
  const visited = site.visits();
  await page.keyboard.press('Shift+F5');
  await page.locator('.work-bar').waitFor();
  await page.locator('.work-bar').waitFor({ state: 'detached' });
  assert.equal(site.visits() - visited, 4);

  // Going away does not lose what is being recorded.
  await page.locator('.screen-row').first().click();
  await page.getByRole('tab', { name: 'Passos' }).click();
  const other = await siteWindow(() => page.getByRole('button', { name: 'Gravar navegando' }).click());
  await page.getByRole('heading', { name: 'Gravando' }).waitFor();
  await press(other.getByRole('button', { name: 'Conta' }));
  await page.locator('.steps li').waitFor();
  await page.keyboard.press('Alt+Home');
  await page.getByRole('button', { name: /^Loja/ }).waitFor();
  await other.close();
  await page.getByText('os passos até ali foram guardados').waitFor();
  assert.deepEqual((await call('openProject', project.id)).project.screens[0].steps.map((step) => step.on.name), ['Conta']);
  console.log('ok gravação guardada mesmo depois de sair da revisão');

  // A step that no longer works says which one, and nothing is left open.
  const [first] = (await call('openProject', project.id)).project.screens;
  const gone = { do: 'click', id: 'x', risky: false, on: { role: 'button', name: 'Sumiu', text: 'Sumiu', path: 'main > button', x: 1, y: 1 } };
  await call('updateProject', project.id, { screens: [{ ...first, steps: [gone] }] });
  const failedRun = await call('run', project.id, [first.id], { links: false });
  assert.equal(failedRun.screens[0].error, 'Passo 1 (Clicar em “Sumiu”): Não encontrei "Sumiu" na página.');
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
  console.log('ok passo que não funciona mais é apontado');

  // Asks before repeating what deletes, and stops with a no.
  const asked = await app.evaluate(({ dialog }) => {
    globalThis.asked = [];
    dialog.showMessageBox = async (...args) => (globalThis.asked.push(args.at(-1).detail), { response: 1 });
    return true;
  });
  assert.ok(asked);
  await call('updateProject', project.id, { screens: [{ ...first, steps: [{ ...gone, risky: true, on: { ...gone.on, name: 'Excluir pedido' } }] }] });
  assert.equal(await call('run', project.id, [first.id], { links: false }), null);
  assert.deepEqual(await app.evaluate(() => globalThis.asked), ['Lista de pedidos: Clicar em “Excluir pedido”']);
  console.log('ok pergunta antes de repetir o que apaga');
  assert.deepEqual(errors, []);
} catch (error) {
  await failed(error, 'steps');
} finally {
  site.close();
  await close();
}
