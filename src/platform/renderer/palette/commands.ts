import { TOOL_IDS, TOOLS } from '@platform/shared/tools';
import type { Theme } from '@platform/shared/settings';
import { openTool, useNavigation } from '../navigation';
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

/** What can be done from every tool. */
export function useCommonCommands(): Command[] {
  const current = useNavigation((state) => state.tool);
  const openPalette = usePalette((state) => state.open);
  return [
    { id: 'palette', title: 'Mostrar todos os comandos', shortcut: 'Ctrl+Shift+P', everywhere: true, run: () => openPalette('commands') },
    ...(current ? [{ id: 'home', title: 'Início: todas as ferramentas', shortcut: 'Ctrl+Shift+H', everywhere: true, run: () => openTool(null) }] : []),
    ...TOOL_IDS.filter((id) => TOOLS[id].status === 'ready' && id !== current).map((id) => ({ id: `tool-${id}`, title: `Abrir ferramenta: ${TOOLS[id].name}`, run: () => openTool(id) })),
    ...(Object.keys(THEMES) as Theme[]).map((theme) => ({ id: `theme-${theme}`, title: `Tema ${THEMES[theme]}`, run: () => attempt(updateSettings({ theme })) })),
  ];
}
