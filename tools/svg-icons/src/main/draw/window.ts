import { BrowserWindow, session } from 'electron';
import { imageOf } from '@tool/shared/svg/compose';
import type { Pixels } from './png';

/** Runs in the hidden page. Its canvas gives exact pixels, whatever the scale of the screen is. */
const DRAW = `async (address, width, height) => {
  const image = new Image();
  image.src = address;
  await image.decode();
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  let text = '';
  for (let at = 0; at < data.length; at += 32768) text += String.fromCharCode.apply(null, data.subarray(at, at + 32768));
  return btoa(text);
}`;

/** Longer than this and the drawing is too heavy to be drawn at all. */
const PATIENCE = 30_000;

export type Draw = (svg: string, width: number, height: number) => Promise<Pixels>;

/**
 * Opens a hidden window to draw in, with no access to anything, and closes it when `work` is done, or
 * with `owner`: a window nobody sees would keep the program open.
 */
export async function withDrawing<T>(owner: BrowserWindow | null, work: (draw: Draw) => Promise<T>): Promise<T> {
  const isolated = session.fromPartition('drawing');
  isolated.webRequest.onBeforeRequest(({ url }, answer) => answer({ cancel: !url.startsWith('data:') }));
  isolated.setPermissionRequestHandler((_, __, answer) => answer(false));
  const window = new BrowserWindow({ show: false, webPreferences: { session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const close = () => {
    if (!window.isDestroyed()) window.destroy();
  };
  owner?.once('closed', close);
  try {
    await window.loadURL('data:text/html,<!doctype html>');
    return await work(async (svg, width, height) => {
      const { promise, reject } = Promise.withResolvers<never>();
      const fail = () => reject(new Error('O desenho é pesado demais para virar imagem.'));
      const timer = setTimeout(fail, PATIENCE);
      window.once('closed', fail);
      window.webContents.once('render-process-gone', fail);
      try {
        const pixels = window.webContents.executeJavaScript(`(${DRAW})(${JSON.stringify(imageOf(svg))}, ${width}, ${height})`) as Promise<string>;
        return { width, height, data: Buffer.from(await Promise.race([pixels, promise]), 'base64') };
      } finally {
        clearTimeout(timer);
        if (!window.isDestroyed()) {
          window.off('closed', fail);
          window.webContents.off('render-process-gone', fail);
        }
      }
    });
  } finally {
    if (owner && !owner.isDestroyed()) owner.off('closed', close);
    close();
  }
}
