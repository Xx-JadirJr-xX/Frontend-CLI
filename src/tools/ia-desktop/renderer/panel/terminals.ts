import type { IaDesktopEvent } from '@tools/ia-desktop/shared/ipc';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import { lineWatcher, watchOutput } from './previews';

interface OpenTerminal {
  terminal: Terminal;
  fit: FitAddon;
  element: HTMLDivElement;
  id: string | null;
  /** Looks for the address of a server in what is printed. */
  watch: (chunk: string) => void;
}

/** Terminals outlive the tab that shows them: a server started there keeps running. */
const open = new Map<string, OpenTerminal>();

/** Always dark: PowerShell and most programs pick colours that vanish on a white background. */
const THEME = { background: '#0f1115', foreground: '#e6e8ee', cursor: '#97a3ff', selectionBackground: '#2a2f4d' };

window.app.onEvent<IaDesktopEvent>((event) => {
  if (event.type !== 'terminal-data' && event.type !== 'terminal-exit') return;
  for (const [key, entry] of open) {
    if (entry.id !== event.id) continue;
    if (event.type === 'terminal-data') {
      entry.terminal.write(event.data);
      entry.watch(event.data);
    }
    else {
      entry.terminal.write('\r\n[terminal encerrado]\r\n');
      entry.id = null;
      open.delete(key);
    }
  }
});

const codeSize = () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--code-size')) || 13;

export function openTerminal(key: string, cwd: string, onError: (reason: unknown) => void): OpenTerminal {
  const existing = open.get(key);
  if (existing) {
    // The size may have changed in the settings since it was opened.
    existing.terminal.options.fontSize = codeSize();
    return existing;
  }
  const terminal = new Terminal({ fontFamily: "'Cascadia Code', Consolas, monospace", fontSize: codeSize(), theme: THEME });
  const fit = new FitAddon();
  terminal.loadAddon(fit);
  const element = document.createElement('div');
  element.className = 'terminal-host';
  const entry: OpenTerminal = { terminal, fit, element, id: null, watch: lineWatcher((lines) => watchOutput(cwd, lines)) };
  open.set(key, entry);
  terminal.onData((data) => entry.id && void window.app.writeTerminal(entry.id, data));
  terminal.onResize(({ cols, rows }) => entry.id && void window.app.resizeTerminal(entry.id, cols, rows));
  window.app.startTerminal(cwd, terminal.cols, terminal.rows).then((id) => {
    entry.id = id;
    if (!open.has(key)) void window.app.stopTerminal(id);
    else void window.app.resizeTerminal(id, terminal.cols, terminal.rows);
  }, (reason: unknown) => {
    // Opening the tab again tries once more.
    closeTerminal(key);
    onError(reason);
  });
  return entry;
}

export function closeTerminal(key: string): void {
  const entry = open.get(key);
  open.delete(key);
  entry?.terminal.dispose();
  if (entry?.id) void window.app.stopTerminal(entry.id);
}
