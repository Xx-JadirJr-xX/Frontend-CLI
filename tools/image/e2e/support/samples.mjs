// Pictures made for the scripts. None comes from a real photo.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const sharp = createRequire(import.meta.url)('sharp');

const DETAILS = {
  IFD0: { Make: 'Marca Teste', Artist: 'Autoria Teste' },
  IFD2: { DateTimeOriginal: '2026:01:02 03:04:05' },
  IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '23/1 30/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '46/1 30/1 0/1' },
};

/** Colours that change from point to point, so anything out of place shows. */
export function scene(width, height) {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data[at++] = Math.round(120 + 100 * Math.sin(x / 37));
      data[at++] = Math.round(120 + 100 * Math.cos(y / 29));
      data[at++] = ((x >> 4) + (y >> 4)) % 2 ? 200 : 60;
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } });
}

/** A folder with good files, bad ones and one inside another folder. */
export async function sampleFolder(root) {
  const folder = join(root, 'fotos de teste');
  mkdirSync(join(folder, 'viagem'), { recursive: true });
  const photo = await scene(1200, 800).withExif(DETAILS).jpeg({ quality: 95 }).toBuffer();
  const files = {
    'a-foto.jpg': photo,
    'b-cortada.jpg': photo.subarray(0, photo.length / 3),
    'c-texto.png': Buffer.from('isto não é uma imagem'),
    'd-desenho.svg': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#0a0"/></svg>'),
    'e-tela.png': await scene(640, 400).png().toBuffer(),
    'viagem/f-outra.jpg': await scene(900, 600).jpeg().toBuffer(),
    'notas.txt': Buffer.from('fica de fora'),
  };
  for (const [name, data] of Object.entries(files)) writeFileSync(join(folder, name), data);
  return { folder, files };
}

export const pixelsOf = async (input) => (await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true }));

/** Answers the windows of the system, which a script cannot click. */
export const answerDialogs = (app, answers) =>
  app.evaluate(({ dialog }, { open, save }) => {
    if (open) dialog.showOpenDialog = async () => ({ filePaths: open });
    if (save !== undefined) dialog.showSaveDialog = async () => ({ filePath: save });
  }, answers);
