// The same application in a window of Windows: npx electron aplicacao/janela.mjs [--certa]
import { app, BrowserWindow } from 'electron';
import { startApp } from './servidor.mjs';

app.on('window-all-closed', () => app.quit());
// Not with an `await` out here: Electron only gets ready after this file has finished.
void app.whenReady().then(async () => {
  const { address } = await startApp({ right: process.argv.includes('--certa') });
  // The title bar is drawn by the page, as in the prototype.
  const window = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, frame: false, backgroundColor: '#141414' });
  await window.loadURL(address);
});
