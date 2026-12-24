import type { BrowserWindow } from 'electron';

/** Longer than a page takes to be drawn, and shorter than it takes to look like nothing happened. */
const LIMIT = 1500;

/**
 * Shows a new window once its page is drawn, so it does not appear empty. The first drawing waits for
 * the graphics card, which another program can keep busy for a minute, so there is a limit to that.
 */
export function showSoon(window: Pick<BrowserWindow, 'once' | 'show' | 'isDestroyed'>, limit = LIMIT): void {
  let shown = false;
  const show = () => {
    clearTimeout(late);
    if (shown || window.isDestroyed()) return;
    shown = true;
    window.show();
  };
  const late = setTimeout(show, limit);
  window.once('ready-to-show', show);
  window.once('closed', () => clearTimeout(late));
}
