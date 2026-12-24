import { nativeTheme, type BrowserWindow } from 'electron';

export const TITLE_BAR_HEIGHT = 40;

/** Same values as `--surface` and `--text` in the interface, for the parts the system draws. */
const COLORS = {
  light: { background: '#f6f6f4', bar: '#f6f6f4', symbols: '#1f1e1c' },
  dark: { background: '#181817', bar: '#181817', symbols: '#ecebe8' },
};

const current = () => COLORS[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'];

export const windowColors = () => ({
  backgroundColor: current().background,
  titleBarOverlay: { color: current().bar, symbolColor: current().symbols, height: TITLE_BAR_HEIGHT },
});

export function followTheme(window: () => BrowserWindow | null): void {
  nativeTheme.on('updated', () => {
    const { backgroundColor, titleBarOverlay } = windowColors();
    window()?.setBackgroundColor(backgroundColor);
    if (process.platform !== 'darwin') window()?.setTitleBarOverlay(titleBarOverlay);
  });
}
