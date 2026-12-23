import { PanelLeft, Search } from 'lucide-react';
import { useLayout } from './layout';
import { Logo } from './Logo';
import { usePalette } from './usePalette';

/** Takes the place of the system title bar. Windows draws its own buttons on the right. `plain` leaves only the name, before there is anything to search or hide. */
export function TitleBar({ plain }: { plain: boolean }) {
  const { sidebar, toggle } = useLayout();
  const openPalette = usePalette((state) => state.open);
  return (
    <header className="titlebar">
      {!plain && (
        <button className="icon-button" aria-label="Barra lateral" aria-pressed={sidebar} title="Barra lateral" onClick={() => toggle('sidebar')}>
          <PanelLeft size={16} />
        </button>
      )}
      <span className="titlebar-name">
        <Logo size={18} /> IA Desktop
      </span>
      {!plain && (
        <button className="titlebar-search" onClick={() => openPalette('commands')}>
          <Search size={14} aria-hidden /> Buscar comandos e conversas
          <kbd>Ctrl+Shift+P</kbd>
        </button>
      )}
    </header>
  );
}
