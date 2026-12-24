// A prototype that is a site and asks who is there: the user signs in once, and what is done to get to a screen is recorded.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { open } from './helpers.mjs';

const server = createServer((request, response) => {
  const isIn = /entrou=sim/.test(request.headers.cookie ?? '');
  const page = isIn || request.url === '/app' ? '<h1>Pedidos</h1><button onclick="titulo.textContent = \'Aberto\'">Abrir</button><p id="titulo">Fechado</p>' : '<h1>Entrar</h1><a href="#" onclick="document.cookie = \'entrou=sim; path=/; max-age=3600\'; location.reload(); return false">Sou eu</a>';
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(`<!doctype html><title>Protótipo</title><body style="font: 16px 'Segoe UI'">${page}</body>`);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const address = `http://127.0.0.1:${server.address().port}`;
const { app, page, errors, close, call, press, failed } = await open();
const siteWindow = async (action) => {
  const opened = app.waitForEvent('window', { predicate: (window) => window.waitForURL(/^http/, { timeout: 15_000 }).then(() => true, () => false) });
  await action();
  return opened;
};
try {
  // A small screen, as the ones of the machines of GitHub.
  await app.evaluate(({ screen }) => {
    screen.getPrimaryDisplay = () => ({ workAreaSize: { width: 1024, height: 720 } });
  });
  const project = await call('createProject', { name: 'Com login', reference: { url: `${address}/` }, target: `${address}/app` });
  await page.reload();
  await page.getByRole('button', { name: /^Com login/ }).click();
  await page.getByRole('button', { name: 'Protótipo e aplicação' }).click();
  // The little picture of the prototype is made in a window too, which closes by itself.
  const pictured = async (before = null) => {
    const picture = page.locator('.board-picture img');
    for (;;) {
      await picture.waitFor();
      const now = await picture.getAttribute('src').catch(() => before);
      if (now !== before) return now;
      await page.waitForTimeout(50);
    }
  };
  const small = await pictured();
  const outside = await siteWindow(() => page.getByRole('button', { name: 'Entrar na conta do protótipo' }).click());
  await page.getByText('Entre na sua conta na janela do protótipo e continue.').waitFor();
  await press(outside.getByRole('link', { name: 'Sou eu' }));
  await outside.getByRole('heading', { name: 'Pedidos' }).waitFor();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.locator('.work-bar').waitFor({ state: 'detached' });
  await pictured(small);
  const [screen] = project.screens;
  const same = await call('run', project.id, [screen.id], { links: false });
  assert.deepEqual([same.screens[0].error, same.screens[0].findings], [null, []]);
  console.log('ok o protótipo lembra quem entrou');

  await page.locator('.screen-row').first().click();
  await page.getByRole('tab', { name: 'Passos' }).click();
  const recording = await siteWindow(() => page.getByRole('button', { name: 'Gravar no protótipo' }).click());
  await page.getByRole('heading', { name: 'Gravando' }).waitFor();
  await press(recording.getByRole('button', { name: 'Abrir' }));
  await page.locator('.steps li').first().waitFor();
  await page.getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('heading', { name: 'Gravando' }).waitFor({ state: 'detached' });
  const { project: after } = await call('openProject', project.id);
  assert.deepEqual([after.screens[0].referenceSteps.map((step) => [step.do, step.on.name]), after.screens[0].steps], [[['click', 'Abrir']], []]);
  const changed = await call('run', project.id, [screen.id], { links: false });
  assert.ok(changed.screens[0].findings.some(({ text }) => text === 'Está escrito “Fechado”, e deveria ser “Aberto”'));
  console.log('ok passos gravados no protótipo');

  await call('forgetSite', project.id, 'reference');
  const out = await call('run', project.id, [screen.id], { links: false });
  assert.match(out.screens[0].error, /No protótipo, Passo 1 .*Não encontrei "Abrir"/);
  assert.deepEqual(errors, []);
  console.log('ok a sessão do protótipo é esquecida');
} catch (error) {
  await failed(error, 'sign-in');
} finally {
  server.close();
  await close();
}
