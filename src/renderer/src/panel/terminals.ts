import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';

interface OpenTerminal {
  terminal: Terminal;
  fit: FitAddon;
  element: HTMLDivElement;
  id: string | null;
}

/** Terminals outlive the tab that shows them: a server started there keeps running. */
const open = new Map<string, OpenTerminal>();

/** Always dark: PowerShell and most programs pick colours that vanish on a white background. */
const THEME = { background: '#0f1115', foreground: '#e6e8ee', cursor: '#97a3ff', selectionBackground: '#2a2f4d' };

window.dueto.onEvent((event) => {
  if (event.type !== 'terminal-data' && event.type !== 'terminal-exit') return;
  for (const [key, entry] of open) {
    if (entry.id !== event.id) continue;
    if (event.type === 'terminal-data') entry.terminal.write(event.data);
    else {
      entry.terminal.write('\r\n[terminal encerrado]\r\n');
      entry.id = null;
      open.delete(key);
    }
  }
});

export function openTerminal(key: string, cwd: string, onError: (reason: unknown) => void): OpenTerminal {
  const existing = open.get(key);
  if (existing) return existing;
  const terminal = new Terminal({ fontFamily: "'Cascadia Code', Consolas, monospace", fontSize: 13, theme: THEME });
  const fit = new FitAddon();
  terminal.loadAddon(fit);
  const element = document.createElement('div');
  element.className = 'terminal-host';
  const entry: OpenTerminal = { terminal, fit, element, id: null };
  open.set(key, entry);
  terminal.onData((data) => entry.id && void window.dueto.writeTerminal(entry.id, data));
  terminal.onResize(({ cols, rows }) => entry.id && void window.dueto.resizeTerminal(entry.id, cols, rows));
  window.dueto.startTerminal(cwd, terminal.cols, terminal.rows).then((id) => {
    entry.id = id;
    if (!open.has(key)) void window.dueto.stopTerminal(id);
    else void window.dueto.resizeTerminal(id, terminal.cols, terminal.rows);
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
  if (entry?.id) void window.dueto.stopTerminal(entry.id);
}
