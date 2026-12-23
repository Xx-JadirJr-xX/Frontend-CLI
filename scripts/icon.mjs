// Draws build/icon.png from build/icon.svg. Run it with Electron: npm run icon
import { app, BrowserWindow } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';

app.disableHardwareAcceleration();
// Not awaited here: Electron is only ready after this file has finished loading.
void app.whenReady().then(async () => {
  const window = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true, sandbox: true } });
  const svg = readFileSync('build/icon.svg', 'utf8');
  await window.loadURL(`data:text/html,${encodeURIComponent(`<style>*{margin:0}svg{display:block;width:512px;height:512px}</style>${svg}`)}`);
  await new Promise((resolve) => setTimeout(resolve, 500));
  const image = await window.webContents.capturePage();
  writeFileSync('build/icon.png', image.resize({ width: 512, height: 512, quality: 'best' }).toPNG());
  app.quit();
});
