// Draws a PNG from each icon.svg. Run it with Electron: npm run icon
import { app, BrowserWindow } from 'electron';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

app.disableHardwareAcceleration();
// Not awaited here: Electron is only ready after this file has finished loading.
void app.whenReady().then(async () => {
  const files = ['build/icon.svg', ...readdirSync('tools').map((id) => `tools/${id}/assets/icon.svg`)].filter((file) => existsSync(file));
  for (const file of files) {
    const window = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true, sandbox: true } });
    await window.loadURL(`data:text/html,${encodeURIComponent(`<style>*{margin:0}svg{display:block;width:512px;height:512px}</style>${readFileSync(file, 'utf8')}`)}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const image = await window.webContents.capturePage();
    writeFileSync(file.replace(/svg$/, 'png'), image.resize({ width: 512, height: 512, quality: 'best' }).toPNG());
    window.destroy();
  }
  app.quit();
});
