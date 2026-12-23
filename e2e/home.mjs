// The start screen of the workstation, and going to a tool and back without losing anything.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from './fake-clis.mjs';
import { launchApp, shots } from './launch.mjs';

const profile = fakeProfile({ codex: readFileSync(new URL('./fake-codex.cjs', import.meta.url), 'utf8') }, { welcomed: true, lastTool: null });
const saved = () => JSON.parse(readFileSync(join(profile.userData, 'settings.json'), 'utf8')).lastTool;
const first = await launchApp(profile);
try {
  const { app, page } = first;
  page.setDefaultTimeout(40_000);
  await page.getByRole('heading', { name: 'Ferramentas', level: 1 }).waitFor();
  assert.equal(await page.getByRole('list', { name: 'Prontas para usar' }).getByRole('listitem').count(), 1);
  assert.equal(await page.getByRole('list', { name: 'Em planejamento' }).getByRole('listitem').count(), 6);
  assert.equal(await page.getByRole('button', { name: 'Início', exact: true }).count(), 0);
  await page.getByText('1 pendência').waitFor();
  await page.screenshot({ path: join(shots, 'home.png') });
  await page.getByRole('navigation').getByRole('button', { name: 'Configurações' }).click();
  await page.getByLabel('Tema', { exact: true }).selectOption('dark');
  await page.getByRole('navigation').getByRole('button', { name: /Ambiente/ }).click();
  await page.getByRole('heading', { name: 'Ambiente' }).waitFor();
  await page.getByRole('navigation').getByRole('button', { name: 'Ferramentas' }).click();
  await page.screenshot({ path: join(shots, 'home-dark.png') });
  console.log('ok tela inicial');

  // By the palette, and with a conversation that goes on while the tool is closed.
  await page.keyboard.press('Control+Shift+P');
  await page.keyboard.type('ia desktop');
  await page.keyboard.press('Enter');
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ filePaths: [folder] });
    dialog.showMessageBox = async () => ({ response: 0 });
  }, mkdtempSync(join(tmpdir(), 'loja-')));
  await page.getByRole('radio', { name: 'Codex' }).and(page.locator(':checked')).waitFor();
  assert.equal(saved(), 'ia-desktop');
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByLabel('Tarefa', { exact: true }).fill('Oi');
  await page.keyboard.press('Enter');
  await page.getByText('Você disse: Oi').waitFor();
  await page.getByLabel('Mensagem', { exact: true }).fill('ainda escrevendo');
  await page.keyboard.press('Control+Shift+H');
  await page.getByText('1 conversa aberta').waitFor();
  assert.equal(saved(), null);
  // The shortcuts of a tool do nothing outside it.
  await page.keyboard.press('Control+n');
  await page.getByRole('heading', { name: 'Ferramentas', level: 1 }).waitFor();
  await page.getByRole('button', { name: 'Abrir IA Desktop' }).click();
  assert.equal(await page.getByLabel('Mensagem', { exact: true }).inputValue(), 'ainda escrevendo');
  await page.getByText('Você disse: Oi').waitFor();
  await page.screenshot({ path: join(shots, 'tool.png') });

  // A form half filled in is still there, and coming back shows the tools whatever was open before.
  await page.getByRole('button', { name: 'Extensões' }).click();
  await page.getByRole('button', { name: 'Adicionar servidor' }).click();
  await page.getByLabel('Nome do servidor').fill('pela metade');
  await page.getByRole('button', { name: 'Início', exact: true }).click();
  await page.keyboard.press('Control+,');
  await page.getByRole('navigation').locator('[aria-current=true]', { hasText: 'Configurações' }).waitFor();
  await page.keyboard.press('Control+Shift+P');
  await page.keyboard.type('ia desktop');
  await page.keyboard.press('Enter');
  assert.equal(await page.getByLabel('Nome do servidor').inputValue(), 'pela metade');
  await page.keyboard.press('Control+Shift+H');
  await page.getByRole('heading', { name: 'Ferramentas', level: 1 }).waitFor();
  await page.getByRole('button', { name: 'Abrir IA Desktop' }).click();
  assert.deepEqual(first.errors, []);
  console.log('ok ir e voltar de uma ferramenta');
} catch (error) {
  await first.page.screenshot({ path: join(shots, 'home-failure.png') });
  throw error;
} finally {
  await first.close();
}

const second = await launchApp(profile);
try {
  await second.page.getByRole('button', { name: 'Nova conversa' }).first().waitFor({ timeout: 40_000 });
  assert.deepEqual(second.errors, []);
  console.log('ok abre onde o usuário parou');
} finally {
  await second.close();
}
