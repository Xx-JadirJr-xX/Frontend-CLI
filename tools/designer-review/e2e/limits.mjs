// What only shows up with big pages, slow servers and changes of mind.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { copyOf, newFolder, open } from './helpers.mjs';

/** Many times longer than what Chromium can draw, and with thousands of elements. */
const long = (color) => `<!doctype html><title>Longa</title><style>body { margin: 0; font: 14px 'Segoe UI' } li { height: 40px } ol { margin: 0; list-style: none; padding: 0 }</style>
  <ol>${Array.from({ length: 1500 }, (_, index) => `<li><a href="/#${index}">Linha ${index}</a> <button${index === 390 ? ` style="background: ${color}"` : ''}>Editar</button></li>`).join('')}</ol>`;
/** The style comes long after the page, and the font long after the style. Without the style, the text has another size. */
const words = (head) => `<!doctype html><title>Fontes</title><style>body { font: 32px Consolas } h1 { font-weight: 400 }</style>${head}<h1>Pedidos de hoje</h1><p>Quarta-feira</p>`;
const slowStyle = words(`<script>addEventListener('load', () => { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = '/lento.css'; document.head.append(link); })</script>`);
const slowFont = readFileSync(process.platform === 'win32' ? join(process.env.WINDIR, 'Fonts', 'georgia.ttf') : '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf');
const later = (ms, answer) => setTimeout(answer, ms);
let color = '#ffd400';
/** Gets stuck as soon as the capture begins, which it knows from the style that is put on the page. */
const busy = `<!doctype html><title>Ocupada</title><style>html { scroll-behavior: smooth }</style><h1>Ocupada</h1><script>
  const looking = setInterval(() => {
    if (getComputedStyle(document.documentElement).scrollBehavior !== 'auto') return;
    clearInterval(looking);
    fetch('/travou');
    setTimeout(() => { for (const end = Date.now() + 6000; Date.now() < end; ); }, 20);
  }, 5);
</script>`;
const stuck = Promise.withResolvers();
/** Answers that never come, until the test is over. */
const hanging = new Set();
const server = createServer((request, response) => {
  if (request.url === '/presa') return hanging.add(response);
  if (request.url === '/lento.css') return later(1200, () => response.writeHead(200, { 'content-type': 'text/css' }).end(`@font-face { font-family: Georgia; src: url(/lenta.ttf); font-display: swap } body { font-family: Georgia, Consolas }`));
  if (request.url === '/lenta.ttf') return later(900, () => response.writeHead(200, { 'content-type': 'font/ttf' }).end(slowFont));
  if (request.url === '/travou') stuck.resolve();
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end(request.url === '/ocupada' ? busy : request.url === '/fontes' ? slowStyle : request.url === '/prontas' ? words('<style>body { font-family: Georgia }</style>') : request.url.startsWith('/prot') ? long('#ffd400') : request.url === '/sessao' ? '<h1>Visitas</h1><p id="n"></p><script>n.textContent = localStorage.n = Number(localStorage.n || 0) + 1</script>' : long(color));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = `http://127.0.0.1:${server.address().port}`;
const { app, page, errors, close, call, create, failed } = await open();
try {
  const project = await call('createProject', { name: 'Longa', reference: { url: `${address}/prototipo` }, target: `${address}/` });
  assert.equal(project.reference.kind, 'site');
  const [screen] = project.screens;
  const started = Date.now();
  const [right] = (await call('run', project.id, [screen.id], { links: false })).screens;
  assert.deepEqual([right.error, right.findings], [null, []]);
  assert.match(right.notes.join('\n'), /mais alta que 16000 px/);
  assert.ok(Date.now() - started < 30_000, `${Date.now() - started} ms`);
  color = '#00a2ff';
  const [wrong] = (await call('run', project.id, [screen.id], { links: false })).screens;
  assert.deepEqual(wrong.findings.map(({ text, target }) => [text, Math.round(target.y / 100)]), [['O fundo é #00A2FF no lugar de #FFD400', 156]]);
  assert.equal((await call('addAddress', project.id, `${address}/prototipo/2`)).screens.length, 2);
  await assert.rejects(call('addAddress', project.id, `${address}/prototipo/2`), /já está na lista/);
  console.log('ok página muito longa, com um site como protótipo');

  // What is compared is the page with its fonts, however long they take.
  const fonts = await call('createProject', { name: 'Fontes', reference: { url: `${address}/prontas` }, target: `${address}/fontes` });
  const [written] = (await call('run', fonts.id, [fonts.screens[0].id], { links: false })).screens;
  assert.deepEqual([written.error, written.findings.map(({ subject, text }) => `${subject}: ${text}`), written.difference], [null, [], 0]);
  console.log('ok espera o estilo e as fontes que demoram');

  // Stopping waits neither for the server nor for a page that is stuck.
  for (const [path, ready] of [['/presa', async () => { while (!hanging.size) await page.waitForTimeout(20); }], ['/ocupada', () => stuck.promise]]) {
    await call('updateProject', project.id, { screens: [{ ...screen, url: address + path }] });
    const running = call('run', project.id, [screen.id], { links: false });
    await page.getByRole('button', { name: 'Parar' }).waitFor();
    await ready();
    await assert.rejects(call('run', project.id, [screen.id], { links: false }), /Espere terminar/);
    await page.waitForTimeout(100);
    const stopped = Date.now();
    await page.getByRole('button', { name: 'Parar' }).click();
    assert.equal(await running, null);
    assert.ok(Date.now() - stopped < 3000, `${path}: ${Date.now() - stopped} ms`);
  }
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1);
  // What was stopped leaves no half result behind.
  assert.equal((await call('openProject', project.id)).runs.length, 2);
  console.log('ok parar no meio');

  // The session of the application lasts from one time to the next, until the user forgets it.
  await call('updateProject', project.id, { screens: [{ ...screen, url: `${address}/sessao` }] });
  const visits = async () => JSON.stringify((await call('run', project.id, [screen.id], { links: false })).screens[0].findings).match(/“(\d)”/)[1];
  assert.deepEqual([await visits(), await visits()], ['1', '2']);
  await call('forgetSite', project.id);
  assert.equal(await visits(), '1');
  console.log('ok a sessão da aplicação é guardada, e apagada quando se pede');

  // The original changes, and what was prepared stays.
  const folder = copyOf('canvas');
  const canvas = await create(folder, address);
  const [first, ...others] = canvas.screens;
  const kept = { ...first, title: 'Meu nome', steps: [{ do: 'press', key: 'Escape', id: 'a', risky: false }] };
  await call('updateProject', canvas.id, { screens: [kept, ...others] });
  const index = join(folder, 'project', 'canvas.json');
  const data = JSON.parse(readFileSync(index, 'utf8'));
  data.boards['Main.dc.html'].w = 1440;
  data.boards['Nova.dc.html'] = { x: 0, y: 5000, w: 300, h: 200, page: 'web' };
  writeFileSync(index, JSON.stringify(data));
  writeFileSync(join(folder, 'project', 'Nova.dc.html'), '<title>Nova</title><script src="./support.js"></script><x-dc><p>{{ nada }}</p></x-dc>');
  const { screens } = await call('refreshReference', canvas.id);
  assert.deepEqual(screens.map(({ title, width }) => `${title} ${width}`), ['Meu nome 1440', 'Pedido 1280', 'Selo 120', 'Pedidos no celular 390', 'Nova 300']);
  assert.equal(screens[0].steps.length, 1);
  // One that can no longer be read leaves the copy in use alone.
  rmSync(join(folder, 'project'), { recursive: true });
  await assert.rejects(call('refreshReference', canvas.id), /Não encontrei telas/);
  assert.match(await call('boardPicture', canvas.id, canvas.reference.boards[1].id), /^data:image\/png/);
  console.log('ok protótipo lido de novo, sem perder o que foi preparado');
  assert.deepEqual(errors, []);

  // Closing the program while it works does not leave it running without a window.
  await call('updateProject', project.id, { screens: [{ ...screen, url: `${address}/presa` }] });
  hanging.clear();
  void call('run', project.id, [screen.id], { links: false }).catch(() => {});
  while (!hanging.size) await sleep(50);
  const isShown = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((window) => window.isVisible()));
  while (!(await isShown())) await sleep(50);
  // The program writes down when it quit, because by then nobody can ask it anything.
  const quitAt = join(newFolder(), 'quit.txt');
  const pid = await app.evaluate(({ app: electron }, path) => {
    electron.once('quit', () => process.getBuiltinModule('node:fs').writeFileSync(path, String(Date.now())));
    return process.pid;
  }, quitAt);
  const asked = await app.evaluate(({ BrowserWindow }) => {
    // After the answer, which would otherwise be lost with the program.
    setTimeout(() => BrowserWindow.getAllWindows().find((window) => window.isVisible()).close(), 50);
    return Date.now();
  });
  // What the tool answers for: no window is left, so Electron quits. A window left behind would hold it.
  while (!existsSync(quitAt) && Date.now() - asked < 5000) await sleep(50);
  assert.ok(existsSync(quitAt), 'O programa continuou aberto 5 s depois de fechar a janela.');
  // From there on it is Windows that unloads the process, which takes long on a busy machine. The event
  // of Playwright is not used: it can be missing even after the process has ended.
  const isRunning = () => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  while (isRunning() && Date.now() - asked < 45_000) await sleep(100);
  assert.ok(!isRunning(), 'O processo não terminou em 45 s.');
  console.log('ok fechar no meio encerra o programa');
} catch (error) {
  await failed(error, 'limits');
} finally {
  server.close();
  server.closeAllConnections();
  await close();
}
