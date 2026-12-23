import type { Theme } from '@platform/shared/settings';
import { PRODUCT_NAME } from '@platform/shared/product';
import { attempt } from '../notices';
import { updateSettings } from '../settings/useSettings';
import { usePalette } from './usePalette';

export interface Command {
  id: string;
  title: string;
  shortcut?: string;
  /** Also works while typing in the terminal, which has shortcuts of its own. */
  everywhere?: boolean;
  run: () => void;
}

const THEMES: Record<Theme, string> = { system: 'igual ao Windows', light: 'claro', dark: 'escuro' };

/** What can be done from every app. `home` is the workstation itself. */
export function useCommonCommands(home: boolean): Command[] {
  const openPalette = usePalette((state) => state.open);
  return [
    { id: 'palette', title: 'Mostrar todos os comandos', shortcut: 'Ctrl+Shift+P', everywhere: true, run: () => openPalette('commands') },
    ...(home ? [] : [{ id: 'home', title: `Abrir a ${PRODUCT_NAME}, com todas as ferramentas`, shortcut: 'Ctrl+Shift+H', everywhere: true, run: () => attempt(window.app.openWorkstation()) }]),
    ...(Object.keys(THEMES) as Theme[]).map((theme) => ({ id: `theme-${theme}`, title: `Tema ${THEMES[theme]}`, run: () => attempt(updateSettings({ theme })) })),
  ];
}
