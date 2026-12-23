// Exporting in every form, and what is in each file.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { fakeProfile } from '../../../testing/fake-clis.mjs';
import { launchApp, shots } from '../../../testing/launch.mjs';

const profile = fakeProfile({});
const target = join(profile.env.USERPROFILE, 'saida');
mkdirSync(target);
/** A dark half and a hollow one. */
const DRAWING = '<svg viewBox="0 0 24 24"><rect width="12" height="24" fill="#112233"/><path d="M12 0h12v24H12z" fill="none" stroke="currentColor" stroke-width="3"/></svg>';

/** Size, whether it has transparency, and the pixel at a place. Reads PNG by the rules of the format. */
function png(file) {
  const data = readFileSync(file);
  const [width, height, channels] = [data.readUInt32BE(16), data.readUInt32BE(20), data[25] === 2 ? 3 : 4];
  const parts = [];
  for (let at = 8; at < data.length; at += data.readUInt32BE(at) + 12) if (data.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(data.subarray(at + 8, at + 8 + data.readUInt32BE(at)));
  const lines = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? out[y * stride + i - channels] : 0;
      const b = y ? out[(y - 1) * stride + i] : 0;
      const c = y && i >= channels ? out[(y - 1) * stride + i - channels] : 0;
      const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      out[y * stride + i] = lines[y * (stride + 1) + 1 + i] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][lines[y * (stride + 1)]];
    }
  }
  return { width, height, transparent: channels === 4, at: (x, y) => [...out.subarray((y * width + x) * channels, (y * width + x + 1) * channels)] };
}

const { app, page, errors, close } = await launchApp('svg-icons', profile);
/** Answers the windows of the system, which a test cannot click. */
const answer = (path) => app.evaluate(({ dialog }, filePath) => {
  dialog.showSaveDialog = async (_, { defaultPath }) => ({ canceled: false, filePath: `${filePath}\\${defaultPath}` });
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
}, path);
const pick = (label, value) => page.getByLabel(label).fill(value);
try {
  await page.getByText('Nenhuma IA está pronta').waitFor({ timeout: 30_000 });
  await answer(target);
  await page.getByTestId('import-file').setInputFiles({ name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(DRAWING) });
  await page.getByLabel('Nome do desenho').fill('Meu ícone');
  await page.keyboard.press('Control+3');
  await page.getByRole('button', { name: 'Salvar SVG…' }).click();
  await page.getByText('Meu ícone.svg').waitFor();
  assert.match(readFileSync(join(target, 'Meu ícone.svg'), 'utf8'), /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 24 24"/);
  await page.getByRole('button', { name: 'Salvar componente…' }).click();
  await page.getByText('MeuIcone.tsx').waitFor();
  assert.match(readFileSync(join(target, 'MeuIcone.tsx'), 'utf8'), /export function MeuIcone\(\{ size = 24/);

  await pick('Cor do texto nas imagens', '#aa0000');
  await page.getByLabel('Largura do PNG').fill('300');
  await page.getByRole('button', { name: 'Salvar PNG…' }).click();
  await page.getByText('Meu ícone-300.png').waitFor();
  const picture = png(join(target, 'Meu ícone-300.png'));
  assert.deepEqual([picture.width, picture.height, picture.transparent], [300, 300, true]);
  assert.deepEqual(picture.at(60, 150), [0x11, 0x22, 0x33, 255]);
  assert.deepEqual(picture.at(225, 150), [0, 0, 0, 0]);
  assert.deepEqual(picture.at(290, 150), [0xaa, 0, 0, 255]);
  await page.getByLabel('Com fundo').check();
  await pick('Cor do fundo do PNG', '#ffcc00');
  await page.getByLabel('Largura do PNG').fill('17');
  await page.getByRole('button', { name: 'Salvar PNG…' }).click();
  await page.getByText('Meu ícone-17.png').waitFor();
  assert.deepEqual(png(join(target, 'Meu ícone-17.png')).at(13, 8), [255, 204, 0]);
  console.log('ok exporta SVG, React e PNG com os pixels certos');

  for (const name of ['Web', 'Android', 'iOS']) await page.getByRole('checkbox', { name: new RegExp(`^${name}`) }).check();
  await pick('Cor do fundo dos ícones', '#ffffff');
  await page.getByText('Mascarável', { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(shots, 'svg-icons-export.png') });
  await page.getByRole('button', { name: 'Exportar ícones…' }).click();
  await page.getByText('Meu ícone - ícones', { exact: true }).waitFor({ timeout: 60_000 });
  const icons = join(target, 'Meu ícone - ícones');
  const sizes = Object.fromEntries(
    readdirSync(icons, { recursive: true, encoding: 'utf8' })
      .filter((path) => path.endsWith('.png'))
      .map((path) => [path.replaceAll('\\', '/'), png(join(icons, path))])
      .map(([path, { width, height, transparent }]) => [path, `${width}x${height}${transparent ? ' transparente' : ''}`]),
  );
  assert.deepEqual(sizes, {
    'Web/apple-touch-icon.png': '180x180',
    'Web/icon-192.png': '192x192 transparente',
    'Web/icon-512.png': '512x512 transparente',
    'Web/icon-maskable-512.png': '512x512',
    'iOS/AppIcon.appiconset/AppIcon-1024.png': '1024x1024',
    'Android/play-store-512.png': '512x512 transparente',
    ...Object.fromEntries(
      Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }).flatMap(([density, factor]) => [
        [`Android/res/mipmap-${density}/ic_launcher.png`, `${48 * factor}x${48 * factor} transparente`],
        [`Android/res/mipmap-${density}/ic_launcher_round.png`, `${48 * factor}x${48 * factor} transparente`],
        [`Android/res/mipmap-${density}/ic_launcher_foreground.png`, `${108 * factor}x${108 * factor} transparente`],
      ]),
    ),
  });
  // Outside the circle that is never cut there is only the background.
  const maskable = png(join(icons, 'Web/icon-maskable-512.png'));
  for (let angle = 0; angle < 360; angle += 5) {
    const [x, y] = [Math.cos, Math.sin].map((of) => Math.round(256 + 206 * of((angle * Math.PI) / 180)));
    assert.deepEqual(maskable.at(x, y), [255, 255, 255]);
  }
  assert.deepEqual(maskable.at(180, 256), [0x11, 0x22, 0x33]);
  assert.deepEqual([...readFileSync(join(icons, 'Windows/icon.ico')).subarray(0, 6)], [0, 0, 1, 0, 7, 0]);
  await page.getByRole('button', { name: 'Exportar ícones…' }).click();
  await page.getByText('Meu ícone - ícones (2)').waitFor({ timeout: 60_000 });
  assert.ok(existsSync(join(target, 'Meu ícone - ícones (2)', 'Web', 'site.webmanifest')));
  console.log('ok exporta os conjuntos, com os tamanhos certos, sempre em uma pasta nova');

  assert.deepEqual(errors, []);

  // Closing with the hidden window of an export still open leaves nothing behind.
  await page.getByRole('button', { name: 'Exportar ícones…' }).click();
  const gone = new Promise((resolve) => app.process().once('exit', resolve));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((window) => window.isVisible()).close()).catch(() => {});
  assert.equal(await Promise.race([gone.then(() => 'saiu'), new Promise((resolve) => setTimeout(resolve, 20_000, 'ficou aberto'))]), 'saiu');
  console.log('ok fechar durante uma exportação encerra o programa');
} finally {
  await close();
}
