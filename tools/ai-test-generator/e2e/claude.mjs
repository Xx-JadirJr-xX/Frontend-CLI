// The same tool with Claude: the scripted CLI of the platform, made to answer with scenarios.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp } from '../../../testing/launch.mjs';

const answer = JSON.stringify({ cenarios: [{ titulo: 'Cupom vence em 30 dias', tipo: 'edge', prioridade: 'high', passos: ['Usar no dia 31'], esperado: 'É recusado', origem: [{ arquivo: null, linha: null, trecho: 'vence em 30 dias' }] }] });
const script = readFileSync(new URL('../../../testing/fake-claude.cjs', import.meta.url), 'utf8');
// It would also ask to write a file, because the request has the word it looks for.
const scripted = [['`Claude ouviu: ${text.slice(0, 60)}`', JSON.stringify(answer)], ['/escreva/i.test(text)', 'false']].reduce((code, [from, to]) => {
  assert.ok(code.includes(from));
  return code.replace(from, () => to);
}, script);

const cwd = mkdtempSync(join(tmpdir(), 'loja de exemplo '));
writeFileSync(join(cwd, 'leia.md'), 'Loja');
const { app, page, errors, close } = await launchApp('ai-test-generator', fakeProfile({ claude: scripted }));
page.setDefaultTimeout(10_000);
try {
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, cwd);
  await page.locator('main').getByRole('button', { name: 'Escolher a pasta do projeto' }).click();
  await page.getByRole('radio', { name: 'Descrição' }).check();
  await page.getByLabel('Descrição ou requisitos').fill('O cupom vence em 30 dias.');
  // From the keyboard, once the CLI is known to be ready.
  await page.locator('button:enabled', { hasText: 'Gerar cenários' }).waitFor();
  await page.keyboard.press('Control+Enter');
  const row = page.locator('tbody tr', { hasText: 'Cupom vence em 30 dias' });
  await row.waitFor();
  assert.doesNotMatch(await row.innerText(), /não está/);
  assert.deepEqual(errors, []);
  console.log('ok gera com o Claude simulado');
} catch (error) {
  console.log(await page.locator('main').innerText().catch(() => ''));
  throw error;
} finally {
  await close();
}
