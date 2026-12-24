import type { BrowserWindow } from 'electron';

/** Longer than a page takes to be drawn, and shorter than it takes to look like nothing happened. */
const LIMIT = 1500;

/**
 * Shows a new window once its page is drawn, so it does not appear empty. The first drawing waits for
 * the graphics card, which another program can keep busy for a minute, so there is a limit to that.
 */
export function showSoon(window: Pick<BrowserWindow, 'once' | 'show' | 'isDestroyed'>, limit = LIMIT): void {
  let done = false;
  const show = () => {
    if (!done && !window.isDestroyed()) window.show();
  };
  const late = setTimeout(show, limit);
  // Whoever showed it. The user may have put it aside since, and it must not come back by itself.
  const finish = () => {
    done = true;
    clearTimeout(late);
  };
  window.once('show', finish);
  window.once('closed', finish);
  window.once('ready-to-show', show);
}
