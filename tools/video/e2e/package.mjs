// The tool as users get it, inside the workstation, with the programs that came along. Needs `npm run pack`.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { folderOfPackaged, launchPackaged } from '../../../testing/packaged.mjs';
import { choose, probe, sample, workFolder } from './support/samples.mjs';

// On Linux FFmpeg is the one of the system.
if (process.platform === 'win32') for (const name of ['ffmpeg/LICENSE.txt', 'ffmpeg/README.txt', 'ffmpeg/LEIA-ME.txt', 'licencas/koffi.txt']) assert.ok(existsSync(join(folderOfPackaged('video'), name)), name);

const folder = workFolder();
const { app, page, errors, close } = await launchPackaged(fakeProfile({}), 'video');
try {
  page.setDefaultTimeout(60_000);
  assert.equal(await page.title(), 'Vídeo');
  await choose(app, sample(join(folder, 'teste.mov'), { seconds: 20, size: '1280x720' }));
  await page.getByRole('button', { name: 'Escolher vídeos' }).click();
  await page.locator('[data-convert]:enabled').click();
  // The pause needs a native library, which has to have come along.
  await page.locator('.job').getByText(/%/).waitFor();
  await page.getByRole('button', { name: 'Pausar', exact: true }).click();
  await page.waitForTimeout(500);
  const held = await page.locator('.job progress').getAttribute('value');
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.job progress').getAttribute('value'), held);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByText(/^Pronto: teste - convertido\.mp4/).waitFor();
  assert.equal(probe(join(folder, 'teste - convertido.mp4')).duration, 20);
  assert.deepEqual(errors, []);
  console.log('ok converte e pausa com o que veio no pacote');
} finally {
  await close();
}
