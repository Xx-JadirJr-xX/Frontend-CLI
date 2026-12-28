// Files dropped from Windows, a picture near the limit of the editor, one beyond it, and one that is broken.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';
import { answerDialogs, sampleFolder, sharp } from './support/samples.mjs';

const place = mkdtempSync(join(tmpdir(), 'imagem-'));
const { folder } = await sampleFolder(place);
const flat = (name, width, height) => sharp({ create: { width, height, channels: 3, background: '#3a7' }, limitInputPixels: false }).jpeg().toFile(join(place, name));
await Promise.all([flat('grande.jpg', 12_000, 8_200), flat('demais.jpg', 12_000, 8_500)]);

const { app, page, errors, close } = await launchApp('image', fakeProfile({}));
const pointer = await page.context().newCDPSession(page);
/** What Chromium receives when Explorer drops files. */
const drop = async (...files) => {
  const data = { items: [], files, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await pointer.send('Input.dispatchDragEvent', { type, x: 600, y: 400, data });
};
try {
  page.setDefaultTimeout(15_000);
  await page.getByRole('heading', { name: 'Converter imagens' }).waitFor();
  await drop(folder, join(place, 'grande.jpg'));
  await page.locator('.picture').nth(6).waitFor();
  assert.equal(await page.locator('.picture').count(), 7);
  await drop(join(place, 'grande.jpg'));
  await page.getByText('Essas imagens já estão na lista.').waitFor();
  console.log('ok recebe pastas e arquivos arrastados, sem repetir');

  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await drop(join(folder, 'e-tela.png'));
  await page.getByTestId('size').getByText('640 × 400').waitFor();
  await drop(folder);
  await page.getByText('Isto é uma pasta.').waitFor();
  await drop(join(place, 'demais.jpg'));
  await page.getByText('A imagem tem 102 megapixels. O máximo é 100.').waitFor();
  await drop(join(folder, 'b-cortada.jpg'));
  await page.getByRole('alert').getByText('corrompido ou incompleto').waitFor();
  // What was open goes on, and can still be changed.
  await page.getByRole('button', { name: 'Cortar e girar' }).first().click();
  await page.getByRole('button', { name: 'Girar para a direita' }).click();
  await page.getByTestId('size').getByText('400 × 640').waitFor();
  console.log('ok recusa a grande demais e a estragada, e a que estava aberta continua');

  const started = Date.now();
  const took = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;
  await drop(join(place, 'grande.jpg'));
  await page.getByTestId('size').getByText('12000 × 8200').waitFor({ timeout: 40_000 });
  const ready = page.locator('canvas[data-testid=result][data-state=full]');
  await ready.waitFor({ timeout: 40_000 });
  console.log(`   98 megapixels abertos em ${took()}`);
  await page.keyboard.press('j');
  await page.getByRole('slider', { name: 'Brilho' }).fill('30');
  await ready.waitFor({ timeout: 40_000 });
  console.log(`   ajustados em ${took()}`);
  const target = join(place, 'saida.jpg');
  await answerDialogs(app, { save: join(place, 'saida.png') });
  await page.keyboard.press('Control+s');
  await page.getByText(/O arquivo terá/).waitFor({ timeout: 60_000 });
  // A place that does not work leaves the file ready for another one.
  await page.getByRole('button', { name: 'Escolher onde salvar' }).click();
  await page.getByText('O nome precisa terminar em .jpg').waitFor();
  await answerDialogs(app, { save: target });
  await page.getByRole('button', { name: 'Escolher onde salvar' }).click();
  await page.getByText('"saida.jpg" foi salva.').waitFor();
  const { width, height } = await sharp(target).metadata();
  assert.deepEqual([width, height], [12_000, 8_200]);
  console.log(`ok edita e salva 98 megapixels em ${took()}`);
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'image-limits-failure.png') }).catch(() => {});
  throw error;
} finally {
  await close();
}
