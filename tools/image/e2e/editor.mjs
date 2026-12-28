// Edits a photo in every way, and compares the saved file with what was on the screen, point by point.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';
import { answerDialogs, pixelsOf, scene, sharp } from './support/samples.mjs';

const place = mkdtempSync(join(tmpdir(), 'imagem-'));
const file = join(place, 'cena.jpg');
const photo = await scene(1600, 1000)
  .withExif({ IFD0: { Make: 'Marca Teste' }, IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '23/1 30/1 0/1' } })
  .jpeg({ quality: 95 })
  .toBuffer();
writeFileSync(file, photo);
const profile = fakeProfile({});

/** Another size of screen: `node tools/image/e2e/editor.mjs --force-device-scale-factor=1.5`. */
const { app, page, errors, close } = await launchApp('image', profile, process.argv.slice(2));
const canvas = page.getByTestId('result');
/** The picture on the screen, when every point of it is there. */
const seen = async () => {
  await page.locator('canvas[data-testid=result][data-state=full]').waitFor();
  const { width, height, data } = await canvas.evaluate((element) => {
    const { data } = element.getContext('2d').getImageData(0, 0, element.width, element.height);
    let text = '';
    for (let at = 0; at < data.length; at += 30_000) text += String.fromCharCode(...data.subarray(at, at + 30_000));
    return { width: element.width, height: element.height, data: btoa(text) };
  });
  return { width, height, data: Buffer.from(data, 'base64') };
};
const at = ({ width, data }, x, y) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
const size = () => page.getByTestId('size').innerText();
/** Drags over the picture, in its own points. */
const drag = async (from, to) => {
  const box = await canvas.boundingBox();
  const [width] = (await size()).split(' × ').map(Number);
  const scale = box.width / width;
  await page.mouse.move(box.x + from[0] * scale, box.y + from[1] * scale);
  await page.mouse.down();
  await page.mouse.move(box.x + ((from[0] + to[0]) / 2) * scale, box.y + ((from[1] + to[1]) / 2) * scale);
  await page.mouse.move(box.x + to[0] * scale, box.y + to[1] * scale);
  await page.mouse.up();
};
const click = async (x, y) => {
  const box = await canvas.boundingBox();
  const [width] = (await size()).split(' × ').map(Number);
  await page.mouse.click(box.x + (x * box.width) / width, box.y + (y * box.width) / width);
};
const slide = async (name, value) => {
  const slider = page.getByRole('slider', { name });
  await slider.fill(String(value));
};
const save = async (path, change = async () => {}) => {
  await answerDialogs(app, { save: path });
  await page.keyboard.press('Control+s');
  const dialog = page.getByRole('dialog', { name: 'Salvar imagem' });
  await dialog.waitFor();
  await change(dialog);
  await dialog.getByText(/O arquivo terá/).waitFor();
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'hidden' });
};
const asPng = (dialog) => dialog.getByRole('radio', { name: 'PNG' }).check({ force: true });

try {
  page.setDefaultTimeout(12_000);
  await answerDialogs(app, { open: [file] });
  await page.getByRole('heading', { name: 'Converter imagens' }).waitFor();
  await page.keyboard.press('Alt+2');
  await page.keyboard.press('Control+o');
  await canvas.waitFor();
  assert.equal(await size(), '1600 × 1000');
  const original = await seen();
  assert.ok(original.data.equals((await pixelsOf(photo)).data));
  console.log('ok abre a foto, igual à original');

  await page.keyboard.press('c');
  await drag([100, 100], [1300, 900]);
  await page.getByText('1200 × 800 pixels').waitFor();
  await page.keyboard.press('Enter');
  await page.getByTestId('size').getByText('1200 × 800').waitFor();
  assert.deepEqual(at(await seen(), 10, 10), at(original, 110, 110));
  await page.getByRole('button', { name: 'Girar para a direita' }).click();
  await page.getByTestId('size').getByText('800 × 1200').waitFor();
  assert.deepEqual(at(await seen(), 799 - 10, 20), at(original, 120, 110));
  await page.getByRole('button', { name: 'Espelhar na horizontal' }).click();
  await slide('Endireitar', 3);
  await page.getByText('3°').waitFor();
  console.log(`ok corta, gira, espelha e endireita: ${await size()}`);

  await page.keyboard.press('s');
  await page.getByRole('spinbutton', { name: 'Largura' }).first().fill('600');
  await page.getByRole('button', { name: 'Redimensionar' }).click();
  await page.getByTestId('size').getByText('600 × ').waitFor();
  await page.keyboard.press('j');
  await slide('Brilho', 20);
  await slide('Saturação', -30);
  await slide('Nitidez', 40);
  await page.keyboard.press('a');
  await drag([50, 50], [250, 180]);
  await page.keyboard.press('r');
  await drag([300, 60], [520, 220]);
  await page.keyboard.press('n');
  await click(80, 300);
  await click(160, 300);
  await page.keyboard.press('t');
  await click(300, 400);
  await page.keyboard.type('Olá, ação!');
  await page.keyboard.press('Escape');
  await page.keyboard.press('e');
  await drag([100, 500], [400, 600]);
  await page.getByRole('button', { name: 'Cobrir' }).click();
  const covered = await seen();
  assert.deepEqual(at(covered, 250, 550), [0, 0, 0, 255]);
  await page.screenshot({ path: join(shots, 'image-editor.png') });
  const kept = JSON.parse(readFileSync(join(await workFolder(), 'work.json'), 'utf8')).edits;
  assert.deepEqual(kept.marks.map(({ type }) => type), ['arrow', 'box', 'number', 'number', 'text', 'hide']);
  assert.deepEqual(kept.marks.filter(({ type }) => type === 'number').map(({ value }) => value), [1, 2]);
  console.log('ok redimensiona, ajusta, marca e esconde');

  const target = join(place, 'saida.png');
  await save(target, asPng);
  const screen = await seen();
  const saved = await pixelsOf(target);
  assert.deepEqual([saved.info.width, saved.info.height], [screen.width, screen.height]);
  assert.ok(saved.data.equals(screen.data), 'o arquivo não é igual à tela');
  assert.equal((await sharp(target).metadata()).exif, undefined);
  assert.ok(readFileSync(file).equals(photo), 'a original mudou');
  console.log('ok o arquivo salvo é igual à tela, em todos os pixels, e a original não mudou');

  await page.keyboard.press('v');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  assert.notDeepEqual(at(await seen(), 250, 550), [0, 0, 0, 255]);
  await page.keyboard.press('Control+y');
  await page.keyboard.press('Control+Shift+z');
  assert.ok((await seen()).data.equals(screen.data));
  console.log('ok desfaz e refaz até o mesmo resultado');

  await page.getByRole('button', { name: 'Comparar' }).click();
  await page.locator('canvas[data-testid=original][data-state=full]').waitFor();
  await page.screenshot({ path: join(shots, 'image-compare.png') });
  await page.getByRole('button', { name: 'Comparar' }).click();

  // The clipboard of the user is not touched: the script answers in its place.
  const copied = await app.evaluate(({ clipboard }) => {
    clipboard.write = async ([item]) => void (globalThis.copied = Buffer.from(await (await item.getType('image/png')).arrayBuffer()).toString('base64'));
    clipboard.read = async () => [{ types: ['image/png'], getType: async () => new Blob([Buffer.from(globalThis.copied, 'base64')]) }];
    return true;
  });
  assert.ok(copied);
  await page.keyboard.press('Control+c');
  await page.getByText('Imagem copiada.').waitFor();
  await page.keyboard.press('Control+v');
  await page.getByRole('main', { name: 'Editando Área de transferência' }).waitFor();
  assert.ok((await seen()).data.equals(screen.data));
  console.log('ok copia o resultado e abre o que foi copiado');

  // The picture that is open is opened again, right after a change: nothing goes back in time.
  await page.getByRole('button', { name: 'Fechar a imagem' }).click();
  await page.locator('.work-open').click();
  await canvas.waitFor();
  await answerDialogs(app, { open: [file] });
  await page.keyboard.press('n');
  await click(400, 750);
  await page.keyboard.press('Control+o');
  await page.waitForTimeout(400);
  await page.keyboard.press('Control+z');
  assert.ok((await seen()).data.equals(screen.data));
  assert.equal(await page.getByRole('button', { name: 'Refazer' }).isEnabled(), true);
  // An export that is no longer the last one made cannot be saved in its place.
  const mixed = await page.evaluate(async (work) => {
    const options = { format: 'png', quality: 90, lossless: true, keepDetails: false, background: '#ffffff' };
    const pixels = () => ({ width: 1, height: 1, data: new Uint8Array(4) });
    const [older] = [await window.app.prepareResult(work, pixels(), options), await window.app.prepareResult(work, pixels(), options)];
    return window.app.saveResult(older.id).then(() => 'salvou', (error) => error.message);
  }, (await workFolder()).split(/[\\/]/).at(-1));
  assert.match(mixed, /não está mais pronto/);
  console.log('ok reabrir não volta no tempo, e só o último arquivo preparado pode ser salvo');
  await page.getByRole('button', { name: 'Fechar a imagem' }).click();
  await page.locator('.work').waitFor();
  await page.locator('.work-open').click();
  await canvas.waitFor();

  // The edits cannot be written: a folder is where their file should go.
  const edits = join(await workFolder(), 'work.json');
  renameSync(edits, `${edits}.antes`);
  mkdirSync(join(edits, 'dentro'), { recursive: true });
  await page.keyboard.press('n');
  await click(300, 700);
  await page.getByText(/O sistema não deixou mudar esta pasta|Não foi possível gravar o arquivo/).waitFor();
  const asked = () => app.evaluate(({ dialog, BrowserWindow }) => {
    let asked = 0;
    dialog.showMessageBoxSync = () => (asked++, 1);
    BrowserWindow.getAllWindows()[0].close();
    return asked;
  });
  assert.equal(await asked(), 1, 'o programa fecharia sem perguntar');
  await page.getByRole('button', { name: 'Fechar a imagem' }).click();
  await page.getByRole('dialog', { name: 'Fechar sem guardar' }).getByRole('button', { name: 'Cancelar' }).click();
  rmSync(edits, { recursive: true });
  renameSync(`${edits}.antes`, edits);
  await page.keyboard.press('Control+z');
  await seen();
  console.log('ok quando não consegue guardar, avisa, pergunta antes de fechar e tenta de novo');

  await page.getByRole('button', { name: 'Fechar a imagem' }).click();
  await page.getByText('Continuar de onde parou').waitFor();
  // The one that was pasted and not changed is not kept.
  assert.equal(await page.locator('.work').count(), 1);
  assert.deepEqual(errors, []);
  var last = screen;
} catch (error) {
  await page.screenshot({ path: join(shots, 'image-editor-failure.png') }).catch(() => {});
  throw error;
} finally {
  await close();
}

async function workFolder() {
  const works = join(profile.dataOf('image'), 'works');
  return join(works, readdirSync(works)[0]);
}

// Another day: the original is gone, and the edits go on.
writeFileSync(file, 'outra coisa');
const again = await launchApp('image', profile);
try {
  const { page } = again;
  page.setDefaultTimeout(12_000);
  await page.getByRole('heading', { name: 'Converter imagens' }).waitFor();
  await page.keyboard.press('Alt+2');
  await page.locator('.work img').waitFor();
  await page.screenshot({ path: join(shots, 'image-works.png') });
  await page.locator('.work-open').click();
  await page.locator('canvas[data-testid=result][data-state=full]').waitFor();
  const same = await page.getByTestId('result').evaluate((element) => {
    const { data } = element.getContext('2d').getImageData(0, 0, element.width, element.height);
    let text = '';
    for (let at = 0; at < data.length; at += 30_000) text += String.fromCharCode(...data.subarray(at, at + 30_000));
    return btoa(text);
  });
  assert.ok(Buffer.from(same, 'base64').equals(last.data));
  await page.getByRole('button', { name: 'Voltar à original' }).click();
  await page.getByTestId('size').getByText('1600 × 1000').waitFor();
  await page.keyboard.press('Control+z');
  await page.getByTestId('size').getByText('600 × ').waitFor();
  console.log('ok fecha, abre de novo e continua de onde parou');

  // Something is hidden in the very moment the picture closes. The list must not show it.
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  await page.evaluate(() => {
    const key = (key, ctrlKey) => window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true }));
    key('z', true);
    document.querySelector('[aria-label="Fechar a imagem"]').click();
    key('y', true);
  });
  await page.locator('.work').waitFor();
  const thumbnail = join(await workFolder(), 'thumbnail.webp');
  if (existsSync(thumbnail)) assert.equal((await sharp(readFileSync(thumbnail)).metadata()).width, 320, 'a miniatura é de antes da última mudança');
  console.log('ok a lista nunca mostra a imagem de antes da última mudança');

  await page.getByRole('button', { name: /Apagar as edições/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Apagar' }).click();
  await page.locator('.work').waitFor({ state: 'detached' });
  assert.deepEqual(again.errors, []);
  console.log('ok apaga a edição guardada');
} catch (error) {
  await again.page.screenshot({ path: join(shots, 'image-editor-failure.png') }).catch(() => {});
  throw error;
} finally {
  await again.close();
}
