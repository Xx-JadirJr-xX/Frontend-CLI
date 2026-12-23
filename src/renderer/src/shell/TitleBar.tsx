import { PanelLeft, Search } from 'lucide-react';
import { useLayout } from './layout';
import { Logo } from './Logo';
import { usePalette } from './usePalette';

/** Takes the place of the system title bar. Windows draws its own buttons on the right. */
export function TitleBar() {
  const { sidebar, toggle } = useLayout();
  const openPalette = usePalette((state) => state.open);
  return (
    <header className="titlebar">
      <button className="icon-button" aria-label="Barra lateral" aria-pressed={sidebar} title="Barra lateral" onClick={() => toggle('sidebar')}>
        <PanelLeft size={16} />
      </button>
      <span className="titlebar-name">
        <Logo size={18} /> IA Desktop
      </span>
      <button className="titlebar-search" onClick={() => openPalette('commands')}>
        <Search size={14} aria-hidden /> Buscar comandos e conversas
        <kbd>Ctrl+Shift+P</kbd>
      </button>
    </header>
  );
}
