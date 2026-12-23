import { useMemo } from 'react';
import { PROVIDERS } from '@shared/provider';
import type { Theme } from '@shared/settings';
import { activeFile, close } from '../editor/documents';
import { groupByProject } from '../Sidebar';
import { useApp } from '../store';
import { folderName } from '../ui/format';
import { PANEL_TABS, useLayout, type PanelTab } from './layout';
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
const TAB_SHORTCUTS: Partial<Record<PanelTab, string>> = { changes: 'Ctrl+Shift+G', files: 'Ctrl+Shift+E', search: 'Ctrl+Shift+F', terminal: "Ctrl+'" };

/** While editing, closing means the file. One with changes is left for the button on its tab, which asks. */
function closeFocusedFile(cwd: string): boolean {
  const file = document.activeElement?.closest('.cm-editor') ? activeFile(cwd) : null;
  if (file && !file.dirty) close(file.key);
  return file !== null;
}

/** Everything that can be done from the keyboard, for what is on the screen now. */
export function useCommands(): Command[] {
  const { view, sessions, projects, pair, show, showBeside, closeSide, closeSession, updateSettings, attempt } = useApp();
  const { toggle, openTab } = useLayout();
  const openPalette = usePalette((state) => state.open);

  return useMemo(() => {
    const groups = groupByProject(projects, Object.values(sessions));
    // Same order as in the sidebar.
    const order = groups.flatMap(({ open }) => open);
    const current = view.screen === 'session' ? sessions[view.id] : undefined;
    const step = (by: number) => {
      if (!order.length) return;
      const at = current ? order.findIndex(({ id }) => id === current.id) : by > 0 ? -1 : 0;
      show({ screen: 'session', id: order[(at + by + order.length) % order.length]!.id });
    };
    const cwd = current?.cwd ?? (view.screen === 'git' ? view.cwd : undefined);
    const commands: (Command | false)[] = [
      { id: 'palette', title: 'Mostrar todos os comandos', shortcut: 'Ctrl+Shift+P', everywhere: true, run: () => openPalette('commands') },
      { id: 'conversations', title: 'Buscar nas conversas', shortcut: 'Ctrl+K', run: () => openPalette('conversations') },
      { id: 'new', title: 'Nova conversa', shortcut: 'Ctrl+N', run: () => show({ screen: 'new' }) },
      { id: 'next', title: 'Próxima conversa', shortcut: 'Ctrl+Tab', everywhere: true, run: () => step(1) },
      { id: 'previous', title: 'Conversa anterior', shortcut: 'Ctrl+Shift+Tab', everywhere: true, run: () => step(-1) },
      current !== undefined && { id: 'close', title: 'Fechar esta conversa ou o arquivo em edição', shortcut: 'Ctrl+W', run: () => (closeFocusedFile(current.cwd) ? undefined : attempt(current.running ? Promise.reject(new Error('A IA ainda está trabalhando nesta conversa. Pare a resposta antes de fechar com o teclado.')) : closeSession(current.id))) },
      current !== undefined && pair?.includes(current.id) === true && { id: 'unsplit', title: 'Desfazer a divisão da tela', run: () => closeSide(pair.find((id) => id !== current.id)!) },
      current !== undefined && pair?.includes(current.id) === true && { id: 'other-side', title: 'Ir para a outra conversa na tela', shortcut: 'Ctrl+Alt+S', run: () => show({ screen: 'session', id: pair.find((id) => id !== current.id)! }) },
      current?.running === true && { id: 'stop', title: 'Parar a resposta', run: () => attempt(window.app.interruptSession(current.id)) },
      { id: 'sidebar', title: 'Mostrar ou esconder a barra lateral', shortcut: 'Ctrl+B', run: () => toggle('sidebar') },
      current !== undefined && { id: 'panel', title: 'Mostrar ou esconder o painel do projeto', shortcut: 'Ctrl+J', run: () => toggle('panel') },
      ...(current
        ? (Object.keys(PANEL_TABS) as PanelTab[]).map((tab): Command => ({
            id: `tab-${tab}`,
            title: `Painel: ${PANEL_TABS[tab]}`,
            ...(TAB_SHORTCUTS[tab] && { shortcut: TAB_SHORTCUTS[tab], everywhere: tab === 'terminal' }),
            run: () => openTab(tab),
          }))
        : []),
      current !== undefined && { id: 'open-file', title: 'Abrir arquivo do projeto', shortcut: 'Ctrl+P', run: () => openPalette('files') },
      cwd !== undefined && { id: 'git', title: 'Abrir o Git deste projeto', run: () => show({ screen: 'git', cwd }) },
      { id: 'settings', title: 'Configurações', shortcut: 'Ctrl+,', everywhere: true, run: () => show({ screen: 'settings' }) },
      { id: 'extensions', title: 'Extensões: servidores MCP e instruções', run: () => show({ screen: 'extensions' }) },
      { id: 'environment', title: 'Ambiente: verificar os CLIs', run: () => show({ screen: 'environment' }) },
      ...(Object.keys(THEMES) as Theme[]).map((theme): Command => ({ id: `theme-${theme}`, title: `Tema ${THEMES[theme]}`, run: () => attempt(updateSettings({ theme })) })),
      ...order.map((session): Command => ({
        id: `session-${session.id}`,
        title: `Ir para: ${session.title} (${PROVIDERS[session.provider].name})`,
        run: () => show({ screen: 'session', id: session.id }),
      })),
      ...(current ? order.filter(({ id }) => id !== current.id) : []).map((session): Command => ({
        id: `beside-${session.id}`,
        title: `Abrir ao lado: ${session.title} (${PROVIDERS[session.provider].name})`,
        run: () => showBeside(session.id),
      })),
      ...groups.map(({ path }): Command => ({ id: `git-${path}`, title: `Git: ${folderName(path)}`, run: () => show({ screen: 'git', cwd: path }) })),
    ];
    return commands.filter((command) => command !== false);
  }, [view, sessions, projects, pair, show, showBeside, closeSide, closeSession, updateSettings, attempt, toggle, openTab, openPalette]);
}
