// Converts a folder with good and bad files, and checks what was written.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';
import { answerDialogs, sampleFolder, sharp } from './support/samples.mjs';

/** On Linux the engine is slower, and AVIF took almost 11 s on a busy machine. Stuck, it would take minutes. */
const CONVERTING = 60_000;

const place = mkdtempSync(join(tmpdir(), 'imagem-'));
const { folder, files } = await sampleFolder(place);
const target = join(place, 'prontas');
mkdirSync(target);
// Already there before, and must stay as it is.
mkdirSync(join(target, 'fotos de teste'));
writeFileSync(join(target, 'fotos de teste', 'a-foto.webp'), 'não me apague');

const { app, page, errors, close } = await launchApp('image', fakeProfile({}));
try {
  page.setDefaultTimeout(12_000);
  await page.getByRole('heading', { name: 'Converter imagens' }).waitFor();
  await answerDialogs(app, { open: [folder] });
  await page.getByRole('button', { name: 'Adicionar pasta' }).click();
  const rows = page.locator('.picture');
  await rows.nth(5).waitFor();
  assert.equal(await rows.count(), 6);
  await page.getByText('JPEG · 1200 × 800').waitFor();
  await page.getByText('Este arquivo não é uma imagem conhecida.').waitFor();
  console.log('ok lista a pasta, com tamanhos, e aponta o que não é imagem');

  await page.getByTestId('result-size').waitFor();
  const size = () => page.getByTestId('result-size').innerText();
  const before = await size();
  await page.getByRole('slider', { name: 'Qualidade' }).fill('10');
  await page.waitForFunction((old) => document.querySelector('[data-testid=result-size]')?.textContent !== old, before);
  const loaded = await page.locator('.pane-picture img').evaluateAll((images) => Promise.all(images.map((image) => image.decode().then(() => [image.naturalWidth, image.naturalHeight]))));
  assert.deepEqual(loaded, [[1200, 800], [1200, 800]]);
  await page.getByRole('button', { name: '100%' }).click();
  await page.locator('.pane-picture').first().evaluate((pane) => pane.scrollTo(80, 60));
  await page.waitForFunction(() => {
    const [a, b] = document.querySelectorAll('.pane-picture');
    return a.scrollLeft === 80 && b.scrollLeft === 80 && b.scrollTop === 60;
  });
  await page.screenshot({ path: join(shots, 'image-convert.png') });
  console.log(`ok prévia lado a lado, de ${before} para ${await size()} com qualidade 10`);

  await page.getByRole('spinbutton', { name: 'Largura' }).fill('300');
  await page.getByLabel('Nome dos arquivos').fill('{nome}');
  await answerDialogs(app, { open: [target] });
  await page.getByRole('button', { name: 'Escolher a pasta' }).click();
  await page.getByText('Uma pasta: prontas').waitFor();
  await page.getByRole('button', { name: 'Converter 6 imagens' }).click();
  await page.getByText('4 imagens convertidas').waitFor({ timeout: CONVERTING });
  await page.getByText('2 não puderam ser convertidas').waitFor();
  await page.locator('.picture', { hasText: 'b-cortada.jpg' }).getByText('corrompido ou incompleto').waitFor();
  await page.screenshot({ path: join(shots, 'image-converted.png') });

  const out = join(target, 'fotos de teste');
  assert.deepEqual(readdirSync(out).sort(), ['a-foto (2).webp', 'a-foto.webp', 'd-desenho.webp', 'e-tela.webp', 'viagem']);
  assert.deepEqual(readdirSync(join(out, 'viagem')), ['f-outra.webp']);
  assert.equal(readFileSync(join(out, 'a-foto.webp'), 'utf8'), 'não me apague');
  const { width, height, format, exif } = await sharp(join(out, 'a-foto (2).webp')).metadata();
  assert.deepEqual({ width, height, format, exif }, { width: 300, height: 200, format: 'webp', exif: undefined });
  for (const [name, data] of Object.entries(files)) assert.ok(readFileSync(join(folder, name)).equals(data), name);
  console.log('ok converte as boas, explica as ruins, tira os dados da foto e não toca no que já existia');

  // The engine ends in the middle of a batch, as a file made to break it would do.
  await page.getByRole('radio', { name: 'AVIF' }).check({ force: true });
  await page.getByRole('spinbutton', { name: 'Largura' }).fill('');
  await page.getByRole('button', { name: 'Converter 6 imagens' }).click();
  await page.locator('.picture[data-state=working]').first().waitFor();
  const killed = await app.evaluate(({ app }) => {
    const engine = app.getAppMetrics().find(({ name, serviceName }) => /Imagem: motor/.test(`${name} ${serviceName}`));
    if (engine) process.kill(engine.pid);
    return Boolean(engine);
  });
  assert.ok(killed, 'o motor não foi encontrado');
  await page.getByText('4 imagens convertidas').waitFor({ timeout: CONVERTING });
  assert.ok(existsSync(join(out, 'a-foto.avif')) && existsSync(join(out, 'e-tela.avif')));
  console.log('ok o motor cai no meio do lote, volta, e nada se perde');

  await page.getByRole('button', { name: 'Ações de e-tela.png' }).click();
  await page.getByRole('menuitem', { name: 'Editar' }).click();
  await page.getByTestId('size').getByText('640 × 400').waitFor();
  console.log('ok leva uma imagem da lista para o editor');

  await page.reload();
  await page.getByRole('heading', { name: 'Converter imagens' }).waitFor();
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: join(shots, 'image-convert-failure.png') }).catch(() => {});
  throw error;
} finally {
  await close();
}
