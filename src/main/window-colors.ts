import { nativeTheme, type BrowserWindow } from 'electron';

export const TITLE_BAR_HEIGHT = 36;

/** Same values as `--bg`, `--surface` and `--text` in the interface, for the parts Windows draws. */
const COLORS = {
  light: { background: '#f3f4f7', bar: '#ffffff', symbols: '#1c2029' },
  dark: { background: '#14161b', bar: '#1b1e25', symbols: '#e6e8ee' },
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
