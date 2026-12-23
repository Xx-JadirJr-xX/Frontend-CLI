// The site preview, with a small server standing in for the project's.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fakeProfile } from './fake-clis.mjs';
import { launchApp, shots } from './launch.mjs';

const server = createServer((request, response) => {
  response.setHeader('content-type', 'text/html; charset=utf-8');
  response.end(request.url === '/outra' ? '<h1>Outra página</h1>' : '<h1>Minha loja</h1><a href="/outra">ir</a><script>console.error("falhou ao carregar")</script>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = `127.0.0.1:${server.address().port}`;

const { app, page, errors, close } = await launchApp(fakeProfile({ codex: readFileSync(new URL('./fake-codex.cjs', import.meta.url), 'utf8') }));
page.setDefaultTimeout(60_000);
/** Runs code inside the previewed site as if the user had acted. Without that, Chromium skips the page when going back. */
const inside = (code) => app.evaluate(({ webContents }, script) => webContents.getAllWebContents().find((contents) => contents.getType() === 'webview')?.executeJavaScript(script, true), code);

try {
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, mkdtempSync(join(tmpdir(), 'loja-')));
  await page.getByRole('radio', { name: 'Codex' }).and(page.locator(':checked')).waitFor();
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Tarefa').fill('Oi');
  await page.keyboard.press('Enter');
  await page.getByText('Você disse: Oi').waitFor();

  // An address printed in the terminal is offered.
  await page.getByRole('tab', { name: 'Terminal' }).click();
  await page.locator('.xterm-rows', { hasText: 'PS ' }).waitFor();
  await page.keyboard.type(`echo http://${address}/`);
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: 'Prévia' }).click();
  await page.getByRole('button', { name: `Abrir ${address}` }).click();
  await page.getByRole('button', { name: 'Citar 1 erro' }).waitFor();
  assert.equal(await inside('document.querySelector("h1").innerText'), 'Minha loja');
  // The site sees nothing of the app or of Node.
  assert.equal(await inside('typeof window.app + typeof process + typeof require'), 'undefinedundefinedundefined');
  // Not even a page that was taken over reads the rest of the disk.
  const secret = join(mkdtempSync(join(tmpdir(), 'ia-desktop-segredo-')), 'segredo.txt');
  writeFileSync(secret, 'conteúdo secreto');
  const secretUrl = pathToFileURL(secret).href;
  assert.equal(await page.evaluate((url) => fetch(url).then((response) => response.text(), () => 'recusado'), secretUrl), 'recusado');
  const stolen = await page.evaluate(
    ({ url, site }) =>
      new Promise((resolve) => {
        const view = document.createElement('webview');
        view.partition = 'persist:preview';
        view.src = site;
        let loads = 0;
        view.addEventListener('dom-ready', async () => {
          loads += 1;
          if (loads === 1) view.src = url;
          else resolve(await view.executeJavaScript('document.body.innerText'));
        });
        view.addEventListener('did-fail-load', () => resolve('recusado'));
        setTimeout(() => resolve('sem resposta'), 8000);
        document.body.append(view);
      }),
    { url: secretUrl, site: `http://${address}/` },
  );
  assert.ok(!stolen.includes('secreto'), stolen);
  await page.evaluate(() => [...document.querySelectorAll('body > webview')].forEach((view) => view.remove()));
  errors.length = 0;
  console.log('ok site isolado, e o disco também');

  // Going to the start screen and back does not load the site again, nor lose the address being typed.
  await inside('window.visita = 1');
  await page.getByLabel('Endereço').fill('meio endere');
  await page.keyboard.press('Control+Shift+H');
  await page.getByRole('button', { name: 'Abrir IA Desktop' }).click();
  await page.getByRole('button', { name: 'Anexar print' }).waitFor();
  assert.equal(await inside('window.visita'), 1);
  assert.equal(await page.getByLabel('Endereço').inputValue(), 'meio endere');
  // What the site does meanwhile is seen on return.
  await page.keyboard.press('Control+Shift+H');
  await inside('history.pushState({}, "", "/durante")');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Abrir IA Desktop' }).click();
  await page.waitForFunction(() => document.querySelector('[aria-label="Endereço"]').value.endsWith('/durante'));
  await inside('history.back()');
  await page.waitForFunction(() => !document.querySelector('[aria-label="Endereço"]').value.endsWith('/durante'));
  console.log('ok site continua ao voltar do início');

  await page.getByRole('button', { name: 'Anexar print' }).click();
  await page.locator('.composer .attachments img').waitFor();
  await page.getByRole('button', { name: 'Citar 1 erro' }).click();
  assert.match(await page.getByLabel('Mensagem').inputValue(), /Erros no console em http:\/\/127[\s\S]*falhou ao carregar/);
  await page.screenshot({ path: join(shots, 'preview.png') });
  console.log('ok print e erros para a IA');

  await inside('document.querySelector("a").click()');
  await page.waitForFunction(() => document.querySelector('[aria-label="Endereço"]').value.endsWith('/outra'));
  await page.getByRole('button', { name: 'Voltar' }).click();
  await page.waitForFunction(() => !document.querySelector('[aria-label="Endereço"]').value.endsWith('/outra'));
  server.close();
  server.closeAllConnections();
  await page.getByRole('button', { name: 'Recarregar' }).click();
  await page.getByText('Confira se o servidor está rodando').waitFor();
  // Trying another address that is down offers to retry that one, not the page from before.
  await page.getByLabel('Endereço').fill('localhost:9');
  await page.keyboard.press('Enter');
  await page.getByText('Não foi possível abrir http://localhost:9/').waitFor();
  console.log('ok navegação e servidor parado');
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'preview-failure.png') });
  throw error;
} finally {
  server.close();
  await close();
}
