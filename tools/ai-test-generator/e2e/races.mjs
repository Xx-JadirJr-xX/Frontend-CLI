// What happens when the user is faster than the program. Its answers are held back on purpose.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp } from '../../../testing/launch.mjs';

const project = (name) => {
  const folder = mkdtempSync(join(tmpdir(), `${name} `));
  mkdirSync(join(folder, 'src'));
  writeFileSync(join(folder, 'src', `${name}.js`), 'export const um = 1;\n');
  return folder;
};
const [first, second] = [project('primeiro'), project('segundo')];
const profile = fakeProfile({ codex: readFileSync(new URL('fake-codex.cjs', import.meta.url), 'utf8') });
writeFileSync(join(profile.env.USERPROFILE, 'respostas.json'), JSON.stringify([{ arquivos: [{ caminho: 'tests/a.test.js', conteudo: '// CT-1' }] }]));
const { app, page, errors, close } = await launchApp('ai-test-generator', profile);
page.setDefaultTimeout(15_000);
const button = (name) => page.getByRole('button', { name, exact: true });
/** Electron keeps the handlers here. Returns what lets the held answers go. */
const hold = async (channel) => {
  await app.evaluate(({ ipcMain }, name) => {
    const handlers = ipcMain._invokeHandlers;
    const handler = handlers.get(name);
    const { promise, resolve } = Promise.withResolvers();
    handlers.set(name, async (...args) => (await promise, handler(...args)));
    globalThis.release = () => (handlers.set(name, handler), resolve());
  }, channel);
  return () => app.evaluate(() => globalThis.release());
};
const open = async (folder) => {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ filePaths: [path] });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, folder);
  await page.keyboard.press('Control+o');
};

try {
  await page.getByRole('heading', { name: 'O que você quer testar?' }).waitFor();
  await open(first);
  await page.getByRole('checkbox', { name: 'src/primeiro.js' }).check();
  await button('Criar vazio e escrever à mão').click();
  await button('Escrever um').click();
  await page.getByRole('region', { name: 'Cenário CT-1' }).waitFor();

  // Text typed while the program is still saving what came before it.
  await page.getByRole('tab', { name: /Testes/ }).click();
  await page.locator('button:enabled', { hasText: 'Escrever os testes de CT-1' }).click();
  await button('Editar tests/a.test.js').click();
  const field = page.getByLabel('Conteúdo de tests/a.test.js');
  await field.fill('// CT-1 antes');
  const saved = await hold('ai-test-generator:edit-proposal');
  await button('Concluir').click();
  await field.fill('// CT-1 depois');
  await saved();
  await page.waitForTimeout(700);
  assert.equal(await field.inputValue(), '// CT-1 depois');
  await button('Concluir').click();
  await field.waitFor({ state: 'detached' });
  await page.getByText('// CT-1 depois').waitFor();
  console.log('ok o que se digita durante a gravação fica');

  // A suite that only arrives after another project was opened.
  const arrived = await hold('ai-test-generator:get-suite');
  await page.getByRole('navigation').getByRole('button', { name: /primeiro\.js/ }).click();
  await open(second);
  await page.getByRole('checkbox', { name: 'src/segundo.js' }).waitFor();
  await arrived();
  await page.waitForTimeout(700);
  assert.equal(await page.getByRole('heading', { name: 'Novos cenários' }).count(), 1);
  assert.equal(await page.getByRole('heading', { name: 'primeiro.js' }).count(), 0);
  assert.deepEqual(errors, []);
  console.log('ok um conjunto atrasado não aparece em outro projeto');
} finally {
  await close();
}
