import { PanelLeft } from 'lucide-react';
import { useLayout } from './layout';
import { Logo } from './Logo';

/** Takes the place of the system title bar. Windows draws its own buttons on the right. */
export function TitleBar() {
  const { sidebar, toggle } = useLayout();
  return (
    <header className="titlebar">
      <button className="icon-button" aria-label="Barra lateral" aria-pressed={sidebar} title="Barra lateral" onClick={() => toggle('sidebar')}>
        <PanelLeft size={16} />
      </button>
      <span className="titlebar-name">
        <Logo size={18} /> IA Desktop
      </span>
    </header>
  );
}
