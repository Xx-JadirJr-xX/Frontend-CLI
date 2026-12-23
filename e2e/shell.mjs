// The parts around the conversations: settings, layout and shortcuts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeProfile } from './fake-clis.mjs';
import { launchApp, shots } from './launch.mjs';

const profile = fakeProfile({ codex: readFileSync(new URL('./fake-codex.cjs', import.meta.url), 'utf8') });
const open = async () => {
  const session = await launchApp(profile);
  session.page.setDefaultTimeout(60_000);
  return session;
};
const colorScheme = (page) => page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches);

const first = await open();
try {
  const { page } = first;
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
  assert.deepEqual(first.errors, []);
  console.log('ok configurações');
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
  console.log('ok configurações depois de reabrir');
} finally {
  await second.close();
}
