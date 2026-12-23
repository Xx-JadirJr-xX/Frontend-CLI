import { describe, expect, it, vi } from 'vitest';
import { acceleratorLabel, toAccelerator } from '@platform/shared/accelerator';
import { GlobalShortcut } from '@platform/main/app/global-shortcut';
import { settingsChange } from '@platform/main/settings';

const press = (code: string, ...held: string[]) => ({
  key: '',
  code,
  ctrlKey: held.includes('ctrl'),
  altKey: held.includes('alt'),
  shiftKey: held.includes('shift'),
  metaKey: held.includes('win'),
});

describe('atalho global', () => {
  it('só aceita combinações que não atrapalham a digitação', () => {
    expect(toAccelerator(press('KeyD', 'ctrl', 'alt'))).toBe('Control+Alt+D');
    expect(toAccelerator(press('ArrowUp', 'win', 'shift'))).toBe('Shift+Super+Up');
    expect(toAccelerator(press('Space', 'alt'))).toBe('Alt+Space');
    expect(toAccelerator(press('KeyA', 'shift'))).toBeNull();
    expect(toAccelerator(press('KeyA'))).toBeNull();
    expect(toAccelerator(press('ControlLeft', 'ctrl'))).toBeNull();
    // On a French keyboard, A is where Q is on others.
    expect(toAccelerator({ ...press('KeyQ', 'ctrl', 'alt'), key: 'a' })).toBe('Control+Alt+A');
    // And Alt may type a symbol.
    expect(toAccelerator({ ...press('KeyE', 'ctrl', 'alt'), key: '€' })).toBe('Control+Alt+E');
    expect(acceleratorLabel('Control+Alt+Space')).toBe('Ctrl+Alt+Espaço');
    expect(settingsChange.safeParse({ globalShortcut: 'Shift+A' }).success).toBe(false);
    expect(settingsChange.safeParse({ globalShortcut: null }).success).toBe(true);
  });

  it('mantém o anterior quando outro programa já usa o novo', () => {
    const registrar = { register: vi.fn((accelerator: string) => accelerator !== 'Alt+Space'), unregister: vi.fn() };
    const shortcut = new GlobalShortcut(registrar, () => {});
    expect(shortcut.set('Control+Alt+D')).toBe(true);
    expect(shortcut.set('Alt+Space')).toBe(false);
    expect(registrar.unregister).not.toHaveBeenCalled();
    expect(shortcut.works('Control+Alt+D')).toBe(true);
    expect(shortcut.set(null)).toBe(true);
    expect(registrar.unregister).toHaveBeenCalledWith('Control+Alt+D');
    expect(shortcut.works('Alt+Space')).toBe(false);
  });
});
