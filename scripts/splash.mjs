// Draws build/splash.bmp, which the portable version shows while it unpacks itself. Run it with Electron: npm run splash
import { app, BrowserWindow } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [width, height] = [440, 150];

/** 24 bits, from the bottom up and with each line filled to 4 bytes: what every version of Windows reads. */
function toBmp(bgra) {
  const line = Math.ceil((width * 3) / 4) * 4;
  const file = Buffer.alloc(54 + line * height);
  file.write('BM');
  file.writeUInt32LE(file.length, 2);
  file.writeUInt32LE(54, 10);
  file.writeUInt32LE(40, 14);
  file.writeInt32LE(width, 18);
  file.writeInt32LE(height, 22);
  file.writeUInt16LE(1, 26);
  file.writeUInt16LE(24, 28);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) bgra.copy(file, 54 + (height - 1 - y) * line + x * 3, (y * width + x) * 4, (y * width + x) * 4 + 3);
  return file;
}

app.disableHardwareAcceleration();
// Not awaited here: Electron is only ready after this file has finished loading.
void app.whenReady().then(async () => {
  const window = new BrowserWindow({ width, height, useContentSize: true, show: false, frame: false, webPreferences: { offscreen: true, sandbox: true } });
  await window.loadFile(resolve('build/splash.html'));
  await new Promise((resolve) => setTimeout(resolve, 500));
  const image = (await window.webContents.capturePage()).resize({ width, height, quality: 'best' });
  writeFileSync('build/splash.bmp', toBmp(image.toBitmap()));
  if (process.argv.includes('--png')) {
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/splash.png', image.toPNG());
  }
  app.quit();
});
