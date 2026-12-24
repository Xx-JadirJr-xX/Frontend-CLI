// Opens without any AI installed: it says what is missing, and what is in the history can still be read.
import assert from 'node:assert/strict';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp } from '../../../testing/launch.mjs';

const { page, errors, close } = await launchApp('ai-compare', fakeProfile({}));
try {
  await page.getByRole('heading', { name: 'Ambiente' }).waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Ambiente (2 pendências)' }).waitFor();
  await page.getByRole('button', { name: 'Nova comparação' }).click();
  await page.getByLabel('Pedido', { exact: true }).fill('Olá');
  await page.getByText('Escolha pelo menos 2 participantes.').waitFor();
  assert.ok(await page.getByRole('button', { name: 'Comparar', exact: true }).isDisabled());
  assert.deepEqual(errors, []);
  console.log('ok abre sem nenhuma IA');
} finally {
  await close();
}
