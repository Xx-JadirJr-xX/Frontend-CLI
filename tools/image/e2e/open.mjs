// Opens the built tool, goes from one side to the other, and is refused what is not valid.
import assert from 'node:assert/strict';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp } from '../../../testing/launch.mjs';

const { page, errors, close } = await launchApp('image', fakeProfile({}));
try {
  page.setDefaultTimeout(12_000);
  await page.getByRole('heading', { name: 'Converter imagens' }).waitFor();
  await page.keyboard.press('Alt+2');
  await page.getByRole('heading', { name: 'Editar uma imagem' }).waitFor();
  await page.getByRole('button', { name: 'Converter', exact: true }).click();
  await page.getByRole('heading', { name: 'Converter imagens' }).waitFor();
  console.log('ok abre e troca entre conversor e editor');

  const refused = (call, ...args) => page.evaluate(([call, args]) => window.app[call](...args).then(() => 'aceito', (error) => error.message), [call, args]);
  const options = { format: 'webp', quality: 80, lossless: false, keepDetails: false, background: '#ffffff', maxWidth: null, maxHeight: null };
  for (const [call, ...args] of [
    ['describePicture', 'C:\\Windows\\win.ini'],
    ['openPicture', '..\\segredo.png'],
    ['openWork', '..\\..\\segredo'],
    ['deleteWork', '..'],
    ['convertPictures', [], { ...options, format: 'exe' }, { name: 'a', place: 'beside' }],
    ['convertPictures', [], options, { name: 'a', place: 'C:\\' }],
    ['saveEdits', 'x', { shapes: [{ type: 'apagar' }] }],
    ['copyResult', { width: 10, height: 10, data: new Uint8Array(4) }],
  ]) assert.notEqual(await refused(call, ...args), 'aceito', call);
  console.log('ok a página não alcança arquivos que ninguém escolheu');
  assert.deepEqual(errors, []);
} finally {
  await close();
}
