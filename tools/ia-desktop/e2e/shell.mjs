// The parts around the conversations: settings, layout and shortcuts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const profile = fakeProfile({ codex: readFileSync(new URL('../../../testing/fake-codex.cjs', import.meta.url), 'utf8') }, {});
const open = async () => {
  const session = await launchApp('ia-desktop', profile);
  session.page.setDefaultTimeout(60_000);
  return session;
};
const colorScheme = (page) => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);

const first = await open();
try {
  const { app, page } = first;
  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => ({ filePaths: ['C:\\Windows'] });
    dialog.showMessageBox = async () => ({ response: 0 });
  });
  await page.getByRole('heading', { name: 'Boas-vindas ao IA Desktop' }).waitFor();
  await page.getByRole('button', { name: 'Escolher pasta' }).click();
  await page.getByRole('button', { name: 'C:\\Windows' }).waitFor();
  await page.getByRole('button', { name: 'Começar' }).waitFor();
  await page.screenshot({ path: join(shots, 'welcome.png') });
  await page.getByRole('button', { name: 'Começar' }).click();
  await page.getByRole('button', { name: 'Conhecer o projeto' }).click();
  assert.match(await page.getByLabel('Tarefa').inputValue(), /^Explique o que este projeto faz/);
  assert.equal(await page.getByRole('button', { name: 'Iniciar', exact: true }).isEnabled(), true);
  await page.getByLabel('Tarefa').fill('');
  console.log('ok boas-vindas');

  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.getByLabel('Tema', { exact: true }).selectOption('dark');
  await page.waitForFunction(() => matchMedia('(prefers-color-scheme: dark)').matches);
  await page.getByRole('button', { name: 'Aumentar tamanho do texto' }).click();
  await page.waitForFunction(() => getComputedStyle(document.body).fontSize === '15px');
  const codex = page.locator('.settings-row', { hasText: 'Codex' });
  await codex.getByLabel('Modelo').selectOption('modelo-a');
  await codex.getByLabel('Esforço').selectOption('high');
  await page.screenshot({ path: join(shots, 'settings.png') });
  await page.getByRole('button', { name: 'Nova conversa' }).click();
  assert.equal(await page.getByLabel('Esforço').inputValue(), 'high');
  console.log('ok configurações');

  // By keyboard and by pointer. Double-click brings the usual width back.
  const width = () => page.locator('.sidebar').evaluate((element) => Math.round(element.getBoundingClientRect().width));
  const line = page.getByRole('separator', { name: 'Largura da barra lateral' });
  // The system may tell the page in the middle of it that the real mouse is somewhere else, which ends the drag. Then it is done again, from the start.
  for (let left = 3; ; left -= 1) {
    await line.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => Math.round(document.querySelector('.sidebar').getBoundingClientRect().width) === 288, null, { timeout: 5000 });
    const box = await line.boundingBox();
    await page.mouse.move(box.x + 5, 400);
    await page.mouse.down();
    await page.mouse.move(box.x + 65, 400, { steps: 4 });
    await page.mouse.up();
    // A slow machine still has moves of the mouse to deliver.
    const isWide = await page.waitForFunction(() => Math.round(document.querySelector('.sidebar').getBoundingClientRect().width) === 348, null, { timeout: 5000 }).then(() => true, () => false);
    if (isWide) break;
    assert.ok(left > 1, `Largura depois do arrasto: ${await width()}`);
  }
  await page.getByRole('button', { name: 'Barra lateral' }).click();
  assert.equal(await page.locator('.sidebar').count(), 0);
  await page.getByRole('button', { name: 'Barra lateral' }).click();
  assert.equal(await width(), 348);
  console.log('ok painéis ajustáveis');

  await page.keyboard.press('Control+Shift+P');
  await page.keyboard.type('tema clar');
  await page.getByRole('option', { name: 'Tema claro' }).waitFor();
  await page.screenshot({ path: join(shots, 'palette.png') });
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !matchMedia('(prefers-color-scheme: dark)').matches);
  await page.keyboard.press('Control+,');
  await page.getByRole('heading', { name: 'Configurações' }).waitFor();
  await page.getByLabel('Tema', { exact: true }).selectOption('dark');
  await page.keyboard.press('Control+n');
  await page.getByLabel('Tarefa').waitFor();
  await page.keyboard.press('Control+b');
  assert.equal(await page.locator('.sidebar').count(), 0);
  await page.keyboard.press('Control+b');
  // Escape gives the focus back to where it was.
  await page.getByLabel('Tarefa').focus();
  await page.keyboard.press('Control+Shift+P');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Tarefa');
  console.log('ok paleta e atalhos');

  await page.getByRole('button', { name: 'Extensões' }).click();
  await page.getByText('Nenhum servidor.').waitFor();
  await page.getByRole('button', { name: 'Adicionar servidor' }).click();
  await page.getByLabel('Nome do servidor').fill('arquivos');
  await page.getByLabel('Comando ou endereço').fill('npx -y servidor "C:\\Meus Documentos"');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.getByText('npx -y servidor C:\\Meus Documentos').waitFor();
  await page.locator('summary', { hasText: 'Codex' }).click();
  await page.getByLabel('AGENTS.md pessoal').fill('Responda em português.');
  await page.screenshot({ path: join(shots, 'extensions.png') });
  await page.getByRole('button', { name: 'Criar arquivo' }).last().click();
  await page.getByText('1 linha', { exact: true }).waitFor();
  assert.equal(readFileSync(join(profile.env.USERPROFILE, '.codex', 'AGENTS.md'), 'utf8'), 'Responda em português.');
  await page.getByRole('button', { name: 'Remover arquivos' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remover' }).click();
  await page.getByText('Nenhum servidor.').waitFor();
  assert.deepEqual(first.errors, []);
  console.log('ok extensões');
} catch (error) {
  await first.page.screenshot({ path: join(shots, 'shell-failure.png') });
  throw error;
} finally {
  await first.close();
}

const second = await open();
try {
  second.page.setDefaultTimeout(60_000);
  assert.equal(await colorScheme(second.page), true);
  await second.page.waitForFunction(() => getComputedStyle(document.body).fontSize === '15px');
  assert.equal(await second.page.locator('.sidebar').evaluate((element) => Math.round(element.getBoundingClientRect().width)), 348);
  await second.page.getByRole('separator', { name: 'Largura da barra lateral' }).dblclick();
  assert.equal(await second.page.locator('.sidebar').evaluate((element) => Math.round(element.getBoundingClientRect().width)), 264);
  console.log('ok configurações e larguras depois de reabrir');
} finally {
  await second.close();
}
