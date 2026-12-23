import { app, session, shell } from 'electron';
import { PREVIEW_PARTITION } from '@shared/preview';
import { isWebUrl } from './validation';

/**
 * The previewed site is a stranger: it gets no permission, no download and nothing of the
 * app. The page can ask for a preview, but how it is made is decided here.
 */
export function securePreview(): void {
  const guests = session.fromPartition(PREVIEW_PARTITION);
  guests.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
  guests.setPermissionCheckHandler(() => false);
  guests.on('will-download', (event) => event.preventDefault());

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event, preferences, params) => {
      if (!isWebUrl(params.src) || params.partition !== PREVIEW_PARTITION) event.preventDefault();
      delete preferences.preload;
      Object.assign(preferences, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false });
    });
    if (contents.getType() !== 'webview') return;
    contents.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event) => {
      if (!isWebUrl(event.url)) event.preventDefault();
    });
  });
}
