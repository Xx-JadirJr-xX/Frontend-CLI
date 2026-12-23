/** A key combination that works in every program, as Electron writes it: `Control+Alt+D`. */
export const ACCELERATOR = /^(?=.*(?:Control|Alt|Super)\+)(?:(?:Control|Alt|Shift|Super)\+){1,4}(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space|Up|Down|Left|Right|Home|End|PageUp|PageDown|Insert)$/;

interface KeyPress {
  key: string;
  code: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

/** What was pressed, or null while it is not a combination that can be used. */
export function toAccelerator({ key: typed, code, ctrlKey, altKey, shiftKey, metaKey }: KeyPress): string | null {
  // Letters change places between keyboards. The place only tells when Alt or Shift made the key type something else.
  const key = /^[a-z]$/i.test(typed) ? typed.toUpperCase() : code.replace(/^(?:Key|Digit|Arrow)/, '');
  const text = [ctrlKey && 'Control', altKey && 'Alt', shiftKey && 'Shift', metaKey && 'Super', key].filter(Boolean).join('+');
  return ACCELERATOR.test(text) ? text : null;
}

const NAMES: Record<string, string> = { Control: 'Ctrl', Super: 'Win', Space: 'Espaço', Up: '↑', Down: '↓', Left: '←', Right: '→' };

export const acceleratorLabel = (accelerator: string) =>
  accelerator
    .split('+')
    .map((part) => NAMES[part] ?? part)
    .join('+');
