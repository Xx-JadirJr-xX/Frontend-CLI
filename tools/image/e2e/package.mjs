// The tool as users get it, inside the workstation, with the native library that came along. Needs `npm run pack`.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { folderOfPackaged, launchPackaged } from '../../../testing/packaged.mjs';
import { answerDialogs, sampleFolder } from './support/samples.mjs';

for (const file of ['licenses/AVISOS.txt', 'licenses/LGPL-3.0.txt', 'node_modules/sharp/LICENSE']) assert.ok(existsSync(join(folderOfPackaged('image'), file)), file);

const { folder } = await sampleFolder(mkdtempSync(join(tmpdir(), 'imagem-')));
const { app, page, errors, close } = await launchPackaged(fakeProfile({}), 'image');
try {
  page.setDefaultTimeout(15_000);
  assert.equal(await page.title(), 'Imagem');
  await page.getByRole('heading', { name: 'Converter imagens' }).waitFor();
  await answerDialogs(app, { open: [folder] });
  await page.getByRole('button', { name: 'Adicionar pasta' }).click();
  await page.getByRole('radio', { name: 'AVIF' }).check({ force: true });
  await page.getByRole('radio', { name: 'Junto de cada original' }).check();
  await page.getByRole('button', { name: 'Converter 6 imagens' }).click();
  await page.getByText('4 imagens convertidas').waitFor();
  assert.ok(existsSync(join(folder, 'a-foto.avif')));
  // The engine that did it came in the package, and is not the one of this repository.
  await page.getByRole('button', { name: 'Ações de e-tela.png' }).click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  await page.locator('canvas[data-testid=result][data-state=full]').waitFor();
  assert.deepEqual(errors, []);
  console.log('ok o pacote abre, converte e edita');
} finally {
  await close();
}
