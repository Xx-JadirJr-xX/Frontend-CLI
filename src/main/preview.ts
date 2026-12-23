import { isAbsolute, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, session, shell } from 'electron';
import { PREVIEW_PARTITION } from '@shared/preview';
import { isWebUrl } from './validation';

const PREVIEW_SCHEMES = new Set(['http:', 'https:', 'ws:', 'wss:', 'data:', 'blob:']);
const schemeOf = (url: string) => url.slice(0, url.indexOf(':') + 1).toLowerCase();

/** Whether a `file:` address is one of the files the interface is made of. */
export function isInterfaceFile(url: string, folder: string): boolean {
  try {
    const route = relative(folder, fileURLToPath(url));
    return route !== '' && !isAbsolute(route) && route.split(sep)[0] !== '..';
  } catch {
    return false;
  }
}

/** The interface comes from `file:`, which would let it read the whole disk. It gets only its own files. */
export function secureInterface(folder: string): void {
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['file://*'] }, ({ url }, answer) => answer({ cancel: !isInterfaceFile(url, folder) }));
}

/**
 * The previewed site is a stranger: it gets no permission, no download and nothing of the
 * app. The page can ask for a preview, but how it is made is decided here.
 */
export function securePreview(): void {
  const guests = session.fromPartition(PREVIEW_PARTITION);
  guests.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
  guests.setPermissionCheckHandler(() => false);
  // The page can send the preview somewhere else later on, and no navigation event tells about it.
  guests.webRequest.onBeforeRequest(({ url }, answer) => answer({ cancel: !PREVIEW_SCHEMES.has(schemeOf(url)) }));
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
