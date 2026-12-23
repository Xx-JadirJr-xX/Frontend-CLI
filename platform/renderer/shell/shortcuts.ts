interface KeyPress {
  key: string;
  code: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/** `Ctrl+Shift+P`, as shown to the user. */
export function matchesShortcut(event: KeyPress, shortcut: string): boolean {
  const parts = shortcut.split('+');
  const key = parts.at(-1)!;
  if (event.ctrlKey !== parts.includes('Ctrl') || event.shiftKey !== parts.includes('Shift') || event.altKey !== parts.includes('Alt') || event.metaKey) return false;
  // The key left of 1 types something else on a Brazilian keyboard, so it is found by its place.
  if (key === "'") return event.code === 'Backquote';
  return event.key.toLowerCase() === key.toLowerCase();
}
