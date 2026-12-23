import { LayoutGrid, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { openTool, useNavigation } from '../navigation';
import { usePalette } from '../palette/usePalette';

/** Takes the place of the system title bar. Windows draws its own buttons on the right. */
export function TitleBar({ name, searchLabel, actions, plain }: { name: ReactNode; searchLabel: string; actions: ReactNode; plain: boolean }) {
  const inTool = useNavigation((state) => state.tool !== null);
  const openPalette = usePalette((state) => state.open);
  return (
    <header className="titlebar">
      {inTool && (
        <button className="icon-button" aria-label="Início" title="Todas as ferramentas (Ctrl+Shift+H)" onClick={() => openTool(null)}>
          <LayoutGrid size={16} />
        </button>
      )}
      {actions}
      <span className="titlebar-name">{name}</span>
      {!plain && (
        <button className="titlebar-search" onClick={() => openPalette('commands')}>
          <Search size={14} aria-hidden /> {searchLabel}
          <kbd>Ctrl+Shift+P</kbd>
        </button>
      )}
    </header>
  );
}
